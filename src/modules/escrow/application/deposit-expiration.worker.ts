import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { AuditActorType, EscrowStatus } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode, buildDomainLog } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { EscrowTransitionService } from './services/escrow-transition.service';

@Injectable()
export class DepositExpirationWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(DepositExpirationWorker.name);
  readonly workerName = 'deposit-expiration';
  private currentRunPromise: Promise<void> | undefined;
  private isRunning = false;
  private readonly workerId: string;

  constructor(
    private readonly escrowRepository: EscrowRepository,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const configuredId = this.configService.get<string>('DEPOSIT_EXPIRATION_WORKER_ID')?.trim();
    this.workerId = configuredId || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    const workerEnabled = (this.configService.get<string>('DEPOSIT_EXPIRATION_WORKER_ENABLED') ?? 'true').toLowerCase();
    if (workerEnabled !== 'true') {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn(
        `DepositExpirationWorker ainda em execucao (workerId=${this.workerId}); ciclo ignorado.`,
      );
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      const batchSize = this.getPositiveIntConfig('DEPOSIT_EXPIRATION_BATCH_SIZE', 50);
      const leaseSeconds = this.getPositiveIntConfig('DEPOSIT_EXPIRATION_LEASE_SECONDS', 120);
      const now = new Date();

      // Reclaim stale leases before claiming new work
      await this.escrowRepository.reclaimStaleLeases(leaseSeconds);

      // Claim PENDING_DEPOSIT escrows with distributed lock
      const escrows = await this.escrowRepository.claimBatchForProcessing({
        workerId: this.workerId,
        limit: batchSize,
        leaseSeconds,
        statuses: [EscrowStatus.PENDING_DEPOSIT],
      });

      let expired = 0;
      let failed = 0;
      let skippedNotExpired = 0;

      for (const escrow of escrows) {
        try {
          // Only process escrows whose expiresAt has passed
          if (!escrow.expiresAt || escrow.expiresAt >= now) {
            skippedNotExpired += 1;
            await this.escrowRepository.releaseLock(escrow.id, this.workerId);
            continue;
          }

          const partnerContext = {
            id: escrow.partner.id,
            code: escrow.partner.code,
            name: escrow.partner.name,
            status: escrow.partner.status,
            apiKeyScopes: [],
          };

          await this.escrowTransitionService.transitionStatus({
            partner: partnerContext,
            transactionId: escrow.id,
            toStatus: 'DEPOSIT_EXPIRED' as EscrowStatus,
            actorType: AuditActorType.SYSTEM,
            actorId: 'deposit-expiration-worker',
            source: 'SYSTEM_OPERATION',
            reason: `Deposito expirado. expiresAt=${escrow.expiresAt?.toISOString() ?? 'null'}.`,
            context: {},
          });

          await this.escrowRepository.releaseLock(escrow.id, this.workerId);
          expired += 1;
        } catch (error) {
          failed += 1;
          await this.escrowRepository.releaseLock(escrow.id, this.workerId);
          const message = error instanceof Error ? error.message : 'Erro desconhecido ao expirar deposito.';
          this.logger.error(
            buildDomainLog({
              operation: 'depositExpiration',
              action: 'expirar deposito',
              entity: 'escrow',
              result: 'falha',
              reason: message,
              transactionId: escrow.id,
              partnerId: escrow.partner.id,
              errorCode: resolveErrorCode(error),
              message: 'Falha ao expirar escrow.',
            }),
          );
        }
      }

      if (expired > 0 || failed > 0 || skippedNotExpired > 0) {
        this.logger.log(
          `Worker de expiracao de depositos executado. workerId=${this.workerId} expirados=${expired} falhas=${failed} ignorados=${skippedNotExpired}`,
        );
      }

      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de expiracao de depositos.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no worker de expiracao de depositos: ${message}`);
    } finally {
      this.isRunning = false;
      this.currentRunPromise = undefined;
    }
    })();
    await this.currentRunPromise;
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    await this.escrowRepository.releaseWorkerLeases(this.workerId);
    if (this.currentRunPromise) {
      await this.currentRunPromise;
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
