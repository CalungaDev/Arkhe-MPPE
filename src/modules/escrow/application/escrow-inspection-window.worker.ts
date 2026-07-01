import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { AuditActorType, EscrowStatus } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { EscrowStrategy, resolveEscrowStrategyFromMetadata } from '../domain/escrow-strategy';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { EscrowService } from './escrow.service';

@Injectable()
export class EscrowInspectionWindowWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(EscrowInspectionWindowWorker.name);
  readonly workerName = 'escrow-inspection-window';
  private isRunning = false;
  private currentRunPromise: Promise<void> | undefined;
  private readonly workerId: string;

  constructor(
    private readonly escrowRepository: EscrowRepository,
    private readonly escrowService: EscrowService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const configuredId = this.configService.get<string>('ESCROW_INSPECTION_WORKER_ID')?.trim();
    this.workerId = configuredId || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    if ((this.configService.get<string>('ESCROW_INSPECTION_WORKER_ENABLED') ?? 'true').toLowerCase() !== 'true') {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) { return; }
    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      const standardInspectionWindowSeconds = this.getPositiveIntConfig('ESCROW_INSPECTION_WINDOW_SECONDS', 48 * 60 * 60);
      const digitalAutoReleaseSeconds = this.getPositiveIntConfig('ESCROW_DIGITAL_AUTORELEASE_SECONDS', 30 * 60);
      const batchSize = this.getPositiveIntConfig('ESCROW_INSPECTION_AUTORELEASE_BATCH_SIZE', 50);
      const leaseSeconds = this.getPositiveIntConfig('ESCROW_INSPECTION_LEASE_SECONDS', 120);
      const now = Date.now();

      // Reclaim stale leases before claiming new work
      await this.escrowRepository.reclaimStaleLeases(leaseSeconds);

      // Claim DELIVERED and DISPATCHED escrows with distributed lock (FOR UPDATE SKIP LOCKED)
      const escrows = await this.escrowRepository.claimBatchForProcessing({
        workerId: this.workerId,
        limit: batchSize,
        leaseSeconds,
        statuses: [EscrowStatus.DELIVERED, EscrowStatus.DISPATCHED],
      });

      let processed = 0;
      for (const escrow of escrows) {
        try {
          const strategy = resolveEscrowStrategyFromMetadata(escrow.metadata);
          if (strategy === EscrowStrategy.SERVICES_MILESTONE) {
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

          if (strategy === EscrowStrategy.DIGITAL_P2P && escrow.status === EscrowStatus.DISPATCHED && escrow.dispatchedAt) {
            const elapsedFromDispatchSeconds = Math.max(0, Math.floor((now - escrow.dispatchedAt.getTime()) / 1000));
            if (elapsedFromDispatchSeconds < digitalAutoReleaseSeconds) {
              await this.escrowRepository.releaseLock(escrow.id, this.workerId);
              continue;
            }

            await this.escrowService.transitionStatus({
              partner: partnerContext,
              transactionId: escrow.id,
              toStatus: EscrowStatus.DELIVERED,
              actorType: AuditActorType.SYSTEM,
              actorId: 'inspection-window-worker',
              source: 'SYSTEM_OPERATION',
              reason: 'Entrega digital considerada concluida por timeout da estrategia DIGITAL_P2P.',
              context: {},
            });
          }

          if (escrow.status !== EscrowStatus.DELIVERED || !escrow.deliveredAt) {
            await this.escrowRepository.releaseLock(escrow.id, this.workerId);
            continue;
          }

          const elapsedFromDeliveredSeconds = Math.max(0, Math.floor((now - escrow.deliveredAt.getTime()) / 1000));
          if (elapsedFromDeliveredSeconds < standardInspectionWindowSeconds) {
            await this.escrowRepository.releaseLock(escrow.id, this.workerId);
            continue;
          }

          await this.escrowService.releasePayment({
            partner: partnerContext,
            transactionId: escrow.id,
            idempotencyKey: `auto-release-${strategy.toLowerCase()}-${escrow.id}`,
            source: 'SYSTEM_AUTORELEASE',
          });

          await this.escrowRepository.releaseLock(escrow.id, this.workerId);
          processed += 1;
        } catch (error) {
          await this.escrowRepository.releaseLock(escrow.id, this.workerId);
          const message = error instanceof Error ? error.message : 'Erro desconhecido no processamento de escrow.';
          this.logger.error(`Falha ao processar escrow ${escrow.id} na janela de inspecao: ${message}`);
        }
      }

      if (processed > 0) {
        this.logger.log(
          `Auto-release por janela de inspecao executado. workerId=${this.workerId} processados=${processed} janelaPadraoSegundos=${standardInspectionWindowSeconds} janelaDigitalSegundos=${digitalAutoReleaseSeconds}`,
        );
      }
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de janela de inspecao.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no worker de janela de inspecao: ${message}`);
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
