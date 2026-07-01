import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditActorType, PartnerStatus, PaymentInstruction, PaymentInstructionStatus } from '@prisma/client';
import { hostname } from 'os';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { EscrowService } from '../../escrow/application/escrow.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { PaymentInstructionRepository } from '../../payment-instruction/infrastructure/payment-instruction.repository';
import { ProviderTransactionStatus } from '../../payments/domain/payment-provider.types';

type ReconcilableInstruction = PaymentInstruction & {
  partner: {
    id: string;
    code: string;
    name: string;
    status: PartnerStatus;
  };
};

type ReconciliationStats = {
  scanned: number;
  succeeded: number;
  failedConfirmed: number;
  unknown: number;
  notFound: number;
};

type ReconciledProviderStatus = 'SUCCEEDED' | 'FAILED';

@Injectable()
export class PaymentInstructionReconciliationService {
  private readonly logger = new Logger(PaymentInstructionReconciliationService.name);
  private readonly workerId: string;

  constructor(
    private readonly escrowService: EscrowService,
    private readonly configService: ConfigService,
    private readonly paymentOrchestrator: PaymentOrchestratorService,
    private readonly paymentInstructionRepository: PaymentInstructionRepository,
  ) {
    const configuredId = this.configService.get<string>('PAYMENT_RECONCILIATION_WORKER_ID')?.trim();
    this.workerId = configuredId || `recon-${hostname()}:${process.pid}`;
  }

  async reconcileBatch(): Promise<ReconciliationStats> {
    const candidates = await this.fetchCandidates();
    const stats: ReconciliationStats = {
      scanned: candidates.length,
      succeeded: 0,
      failedConfirmed: 0,
      unknown: 0,
      notFound: 0,
    };

    for (const instruction of candidates) {
      try {
        const providerStatus = await this.resolveProviderStatus(instruction);

        if (providerStatus.status === 'SUCCEEDED') {
          await this.applyResult(instruction, PaymentInstructionStatus.SUCCEEDED, providerStatus);
          stats.succeeded += 1;
          continue;
        }

        if (providerStatus.status === 'FAILED') {
          await this.applyResult(instruction, PaymentInstructionStatus.FAILED, providerStatus);
          stats.failedConfirmed += 1;
          continue;
        }

        if (providerStatus.status === 'NOT_FOUND') {
          await this.markAsUnknown(instruction, {
            failureCode: 'PROVIDER_RECON_STATUS_NOT_FOUND',
            failureMessage:
              providerStatus.reason ??
              'Instrucao nao encontrada no provedor durante reconciliacao. Estado mantido como UNKNOWN.',
          });
          stats.notFound += 1;
          this.logger.error(
            `ALERTA_RECONCILIACAO: instrucao nao encontrada no provedor. instructionId=${instruction.id} partnerId=${instruction.partnerId}`,
          );
          continue;
        }

        await this.markAsUnknown(instruction, {
          failureCode: 'PROVIDER_RECON_STATUS_UNKNOWN',
          failureMessage:
            providerStatus.reason ??
            'Estado ainda indefinido no provedor durante reconciliacao. Mantido como UNKNOWN.',
        });
        stats.unknown += 1;
      } catch (error) {
        const reason = this.resolveErrorMessage(error);
        await this.markAsUnknown(instruction, {
          failureCode: 'PROVIDER_RECON_QUERY_ERROR',
          failureMessage: reason,
        });
        stats.unknown += 1;
        this.logger.warn(
          `Falha ao reconciliar instrucao ${instruction.id} com provedor: ${reason}`,
        );
      } finally {
        // Always release the distributed lock after processing
        await this.paymentInstructionRepository.releaseLock(instruction.id, this.workerId);
      }
    }

    return stats;
  }

  private async fetchCandidates(): Promise<ReconcilableInstruction[]> {
    const now = Date.now();
    const pendingCutoff = new Date(now - this.getPendingMaxAgeSeconds() * 1000);
    const failedCutoff = new Date(now - this.getFailedSuspectMaxAgeSeconds() * 1000);
    const batchSize = this.getBatchSize();
    const leaseSeconds = this.getLeaseSeconds();

    const suspectFailureCodes = [
      'PROVIDER_DISPATCH_ERROR',
      'PROVIDER_DISPATCH_UNKNOWN',
      'PROVIDER_DISPATCH_TIMEOUT',
      'PROVIDER_DISPATCH_NETWORK',
      'PROVIDER_DISPATCH_AMBIGUOUS_HTTP',
      'PROVIDER_RECON_STATUS_UNKNOWN',
      'PROVIDER_RECON_QUERY_ERROR',
    ];

    // Claim in three batches to cover all OR conditions of the original query.
    // Each batch uses FOR UPDATE SKIP LOCKED with distributed lease.
    const [processingUnknown, pendingOld, failedSuspect] = await Promise.all([
      this.paymentInstructionRepository.claimReconciliationBatch({
        workerId: this.workerId,
        limit: batchSize,
        leaseSeconds,
        statuses: [PaymentInstructionStatus.PROCESSING, PaymentInstructionStatus.UNKNOWN],
      }),
      this.paymentInstructionRepository.claimReconciliationBatch({
        workerId: this.workerId,
        limit: batchSize,
        leaseSeconds,
        statuses: [PaymentInstructionStatus.PENDING],
        olderThanCreatedAt: pendingCutoff,
      }),
      this.paymentInstructionRepository.claimReconciliationBatch({
        workerId: this.workerId,
        limit: batchSize,
        leaseSeconds,
        statuses: [PaymentInstructionStatus.FAILED],
        olderThanUpdatedAt: failedCutoff,
        failureCodes: suspectFailureCodes,
      }),
    ]);

    const all = [...processingUnknown, ...pendingOld, ...failedSuspect];
    // Deduplicate by id (in case an instruction appears in multiple batches)
    const seen = new Set<string>();
    return all.filter((instruction) => {
      if (seen.has(instruction.id)) return false;
      seen.add(instruction.id);
      return true;
    }) as ReconcilableInstruction[];
  }

  private async resolveProviderStatus(instruction: ReconcilableInstruction): Promise<ProviderTransactionStatus> {
    return this.paymentOrchestrator.getTransactionStatus({
      partnerId: instruction.partnerId,
      providerCode: instruction.providerCode,
      transactionId: instruction.transactionId,
      instructionType: instruction.type,
      paymentInstructionId: instruction.id,
      providerReference: instruction.providerReference ?? undefined,
      idempotencyKey: instruction.idempotencyKey,
    });
  }

  private async applyResult(
    instruction: ReconcilableInstruction,
    providerStatus: ReconciledProviderStatus,
    statusResult: ProviderTransactionStatus,
  ): Promise<void> {
    const partnerContext: CurrentPartner = {
      id: instruction.partner.id,
      code: instruction.partner.code,
      name: instruction.partner.name,
      status: instruction.partner.status,
      apiKeyScopes: [],
    };

    await this.escrowService.applyPaymentInstructionResult({
      partner: partnerContext,
      transactionId: instruction.transactionId,
      paymentInstructionId: instruction.id,
      instructionType: instruction.type,
      providerStatus,
      providerCode: instruction.providerCode,
      amountMinor: statusResult.amountMinor,
      currency: statusResult.currency,
      providerReference: statusResult.providerReference ?? instruction.providerReference ?? undefined,
      reason: statusResult.reason,
      context: {},
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-reconciliation',
      source: 'PAYMENT_RECONCILIATION',
    });
  }

  private async markAsUnknown(
    instruction: ReconcilableInstruction,
    input: { failureCode: string; failureMessage: string },
  ): Promise<void> {
    const nextStatus = PaymentInstructionStatus.UNKNOWN;
    const normalizedFailureMessage = input.failureMessage.slice(0, 512);

    // Use updateMany with lockedBy guard to ensure we only update our own claim
    await this.paymentInstructionRepository.update(instruction.id, {
      status: nextStatus,
      failureCode: input.failureCode,
      failureMessage: normalizedFailureMessage,
      lockedAt: null,
      lockedBy: null,
    });
  }

  private getBatchSize(): number {
    return this.getPositiveIntConfig('PAYMENT_RECONCILIATION_BATCH_SIZE', 50);
  }

  private getLeaseSeconds(): number {
    return this.getPositiveIntConfig('PAYMENT_RECONCILIATION_LEASE_SECONDS', 300);
  }

  private getPendingMaxAgeSeconds(): number {
    return this.getPositiveIntConfig('PAYMENT_RECONCILIATION_PENDING_MAX_AGE_SECONDS', 300);
  }

  private getFailedSuspectMaxAgeSeconds(): number {
    return this.getPositiveIntConfig('PAYMENT_RECONCILIATION_FAILED_SUSPECT_MAX_AGE_SECONDS', 120);
  }

  private getPositiveIntConfig(key: string, fallback: number): number {
    const raw = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(raw) || raw <= 0) {
      return fallback;
    }
    return Math.floor(raw);
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message.slice(0, 512);
    }

    return 'Falha inesperada durante reconciliacao com o provedor.';
  }
}
