import { Injectable, Logger } from "@nestjs/common";
import { GracefulShutdownService, GracefulShutdownWorker } from "../../../common/graceful-shutdown/graceful-shutdown.service";
import { ConfigService } from "@nestjs/config";
import { Cron, CronExpression } from "@nestjs/schedule";
import { hostname } from "os";
import {
  AuditActorType,
  EscrowStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../../../prisma/prisma.service";
import { EscrowRepository } from "../infrastructure/escrow.repository";
import { ReleasePolicyService } from "./services/release-policy.service";
import { EscrowTransitionService } from "./services/escrow-transition.service";
import { EscrowProviderResolutionService } from "./services/escrow-provider-resolution.service";
import { EscrowPolicyRepository } from "../infrastructure/adapters/escrow-policy.repository";
import { PaymentInstructionOrchestrator } from "./services/payment-instruction-orchestrator.service";
import { CurrentPartner } from "../../../common/types/current-partner.type";
import { withSerializableRetry } from "../../../common/database/with-serializable-retry";
import { buildDomainLog } from "../../../common/observability/observability-log.util";

@Injectable()
export class EscrowAutoReleaseWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(EscrowAutoReleaseWorker.name);
  readonly workerName = "escrow-auto-release";
  private isRunning = false;
  private currentRunPromise: Promise<void> | undefined;
  private readonly workerId: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly escrowRepository: EscrowRepository,
    private readonly releasePolicyService: ReleasePolicyService,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
    private readonly escrowPolicyRepository: EscrowPolicyRepository,
    private readonly paymentInstructionOrchestrator: PaymentInstructionOrchestrator,
    private readonly configService: ConfigService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const configuredId = this.configService.get<string>("ESCROW_AUTORELEASE_WORKER_ID")?.trim();
    this.workerId = configuredId || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredInspections() {
    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      return;
    }
    this.isRunning = true;
    this.currentRunPromise = (async () => {
    const leaseSeconds = this.getPositiveIntConfig("ESCROW_AUTORELEASE_LEASE_SECONDS", 120);
    const now = new Date();

    // Reclaim stale escrow leases before processing
    await this.escrowRepository.reclaimStaleLeases(leaseSeconds);

    const expiredSessions = await this.prisma.inspectionSession.findMany({
      where: {
        acceptedAt: null,
        autoReleased: false,
        endsAt: { lte: now },
      },
      include: {
        escrow: {
          include: {
            partner: true,
          },
        },
      },
    });

    let processed = 0;
    let skipped = 0;
    let failed = 0;

    for (const session of expiredSessions) {
      const escrowId = session.escrow.id;

      // Try to claim the escrow with distributed lock
      const claimedEscrow = await this.escrowRepository.tryClaimOne(
        escrowId,
        this.workerId,
        leaseSeconds,
      );

      if (!claimedEscrow) {
        skipped += 1;
        continue;
      }

      const escrow = claimedEscrow;

      try {
        if (escrow.status !== EscrowStatus.INSPECTION_WINDOW) {
          await this.escrowRepository.releaseLock(escrowId, this.workerId);
          continue;
        }

        const effectivePolicyId = await this.resolveEffectivePolicyId(
          escrow.id,
          escrow.policyId,
          escrow.partnerId,
        );
        if (!effectivePolicyId) {
          this.logger.warn(
            `Escrow ${escrow.id} sem politica e parceiro ${escrow.partnerId} sem politica default. Ignorando.`,
          );
          await this.escrowRepository.releaseLock(escrowId, this.workerId);
          continue;
        }

        const evaluation = await this.releasePolicyService.evaluateForEscrow(
          escrow.id,
          effectivePolicyId,
          escrow.status,
        );

        const partnerContext: CurrentPartner = {
          id: escrow.partner.id,
          code: escrow.partner.code,
          name: escrow.partner.name,
          status: escrow.partner.status,
          apiKeyScopes: escrow.partner.apiKeyScopes ?? [],
        };

        if (evaluation.shouldAutoRelease) {
          await this.executeAutoRelease(session, escrow, partnerContext, effectivePolicyId);
        } else if (evaluation.requiresManualReview) {
          await this.executeManualReview(escrow, partnerContext, evaluation.reason);
        }

        await this.escrowRepository.releaseLock(escrowId, this.workerId);
        processed += 1;
      } catch (error) {
        failed += 1;
        await this.escrowRepository.releaseLock(escrowId, this.workerId);
        const message = error instanceof Error ? error.message : "Erro desconhecido";
        this.logger.error(
          buildDomainLog({
            operation: "autoRelease",
            action: "processar sessao expirada",
            entity: "escrow",
            result: "falha",
            reason: message,
            partnerId: escrow.partnerId,
            transactionId: escrow.id,
            errorCode: (error as any)?.code,
            message: `Falha ao processar escrow ${escrow.id} no auto-release: ${message}`,
          }),
        );
      }
    }

    if (processed > 0 || skipped > 0 || failed > 0) {
      this.logger.log(
        `EscrowAutoReleaseWorker concluido. workerId=${this.workerId} processados=${processed} ignorados=${skipped} falhas=${failed}`,
      );
    }
    })();
    await this.currentRunPromise;
    this.isRunning = false;
    this.currentRunPromise = undefined;
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    await this.escrowRepository.releaseWorkerLeases(this.workerId);
    if (this.currentRunPromise) {
      await this.currentRunPromise;
    }
  }

  private async resolveEffectivePolicyId(
    escrowId: string,
    policyId: string | null,
    partnerId: string,
  ): Promise<string | null> {
    if (policyId) {
      return policyId;
    }

    const defaultPolicy = await this.escrowPolicyRepository.findDefaultByPartnerId(partnerId);
    if (defaultPolicy) {
      this.logger.log(
        `Escrow ${escrowId} sem policyId, usando politica default ${defaultPolicy.id} (${defaultPolicy.name}) do parceiro ${partnerId}.`,
      );
      return defaultPolicy.id;
    }

    return null;
  }

  private async executeAutoRelease(
    session: { id: string },
    escrow: {
      id: string;
      partnerId: string;
      amountMinor: bigint;
      currency: string;
      metadata: Prisma.JsonValue | null;
    },
    partnerContext: CurrentPartner,
    policyId: string,
  ) {
    const providerCode =
      this.escrowProviderResolutionService.extractProviderCodeFromTransactionMetadata(
        escrow.metadata,
      );
    const idempotencyKey = `autorelease:${escrow.id}`;
    const reason = `Auto-liberacao por expiracao da janela de inspecao (politica ${policyId}).`;

    try {
      await withSerializableRetry(
        () =>
          this.prisma.$transaction(
            async (tx) => {
              const resolvedProvider = providerCode ?? "UNKNOWN";

              const instruction = await this.paymentInstructionOrchestrator.createInstructionInTransaction(tx, {
                partnerId: escrow.partnerId,
                transactionId: escrow.id,
                type: PaymentInstructionType.RELEASE,
                amountMinor: escrow.amountMinor,
                currency: escrow.currency,
                providerCode: resolvedProvider,
                idempotencyKey,
              });

              await this.paymentInstructionOrchestrator.applyPaymentInstructionResultWithinTransaction(tx, {
                partner: partnerContext,
                transactionId: escrow.id,
                paymentInstructionId: instruction.id,
                instructionType: PaymentInstructionType.RELEASE,
                providerStatus: PaymentInstructionStatus.SUCCEEDED,
                providerCode: resolvedProvider,
                amountMinor: escrow.amountMinor,
                currency: escrow.currency,
                reason,
                context: {},
                actorType: AuditActorType.SYSTEM,
                actorId: "auto-release-worker",
                source: "SYSTEM_AUTORELEASE",
              });

              await tx.inspectionSession.update({
                where: { id: session.id },
                data: {
                  autoReleased: true,
                  acceptedAt: new Date(),
                  acceptedBy: "system",
                },
              });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
          ),
        {
          onRetry: ({ attempt, delayMs }) => {
            this.logger.warn(
              buildDomainLog({
                operation: "autoRelease",
                action: "reexecutar transacao serializavel",
                entity: "escrow",
                result: "reexecucao",
                reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
                partnerId: escrow.partnerId,
                transactionId: escrow.id,
                message: "Retry de transacao serializavel executado para auto-liberacao.",
              }),
            );
          },
          onExhausted: ({ attempts, error }) => {
            this.logger.error(
              buildDomainLog({
                operation: "autoRelease",
                action: "reexecutar transacao serializavel",
                entity: "escrow",
                result: "falha",
                reason: `Retries esgotados apos ${attempts} tentativa(s).`,
                partnerId: escrow.partnerId,
                transactionId: escrow.id,
                errorCode: error.code,
                message: "Retries serializaveis esgotados para auto-liberacao.",
              }),
            );
          },
        },
      );

      this.logger.log(
        buildDomainLog({
          operation: "autoRelease",
          action: "auto-liberar escrow",
          entity: "escrow",
          result: "sucesso",
          reason,
          partnerId: escrow.partnerId,
          transactionId: escrow.id,
          message: `Escrow ${escrow.id} auto-liberado para COMPLETED.`,
        }),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro desconhecido";
      this.logger.error(
        buildDomainLog({
          operation: "autoRelease",
          action: "auto-liberar escrow",
          entity: "escrow",
          result: "falha",
          reason: message,
          partnerId: escrow.partnerId,
          transactionId: escrow.id,
          errorCode: (err as any)?.code,
          message: `Falha ao auto-liberar escrow ${escrow.id}: ${message}`,
        }),
      );
    }
  }

  private async executeManualReview(
    escrow: { id: string; partnerId: string },
    partnerContext: CurrentPartner,
    reason?: string,
  ) {
    try {
      await this.escrowTransitionService.transitionStatus({
        partner: partnerContext,
        transactionId: escrow.id,
        toStatus: EscrowStatus.MANUAL_REVIEW,
        actorType: AuditActorType.SYSTEM,
        source: "SYSTEM_AUTORELEASE",
        actorId: "auto-release-worker",
        reason: reason ?? "Revisao manual exigida pela politica de auto-liberacao.",
        context: {},
      });

      this.logger.log(
        buildDomainLog({
          operation: "autoRelease",
          action: "mover para revisao manual",
          entity: "escrow",
          result: "sucesso",
          reason: reason ?? "Politica exigiu revisao manual.",
          partnerId: escrow.partnerId,
          transactionId: escrow.id,
          message: `Escrow ${escrow.id} movido para MANUAL_REVIEW.`,
        }),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro desconhecido";
      this.logger.error(
        buildDomainLog({
          operation: "autoRelease",
          action: "mover para revisao manual",
          entity: "escrow",
          result: "falha",
          reason: message,
          partnerId: escrow.partnerId,
          transactionId: escrow.id,
          errorCode: (err as any)?.code,
          message: `Falha ao mover escrow ${escrow.id} para MANUAL_REVIEW: ${message}`,
        }),
      );
    }
  }

  private getPositiveIntConfig(key: string, fallback: number): number {
    const parsed = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return Math.floor(parsed);
  }
}
