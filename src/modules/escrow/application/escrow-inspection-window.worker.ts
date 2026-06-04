import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditActorType, EscrowStatus, PartnerStatus } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { EscrowStrategy, resolveEscrowStrategyFromMetadata } from '../domain/escrow-strategy';
import { EscrowService } from './escrow.service';

@Injectable()
export class EscrowInspectionWindowWorker {
  private readonly logger = new Logger(EscrowInspectionWindowWorker.name);
  private readonly workerName = 'escrow-inspection-window';
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly escrowService: EscrowService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    if ((this.configService.get<string>('ESCROW_INSPECTION_WORKER_ENABLED') ?? 'true').toLowerCase() !== 'true') {
      return;
    }

    if (this.isRunning) {
      this.logger.warn('EscrowInspectionWindowWorker ainda em execucao; ciclo ignorado.');
      return;
    }

    this.isRunning = true;
    try {
      const standardInspectionWindowSeconds = this.getPositiveIntConfig('ESCROW_INSPECTION_WINDOW_SECONDS', 48 * 60 * 60);
      const digitalAutoReleaseSeconds = this.getPositiveIntConfig('ESCROW_DIGITAL_AUTORELEASE_SECONDS', 30 * 60);
      const batchSize = this.getPositiveIntConfig('ESCROW_INSPECTION_AUTORELEASE_BATCH_SIZE', 50);
      const now = Date.now();

      const escrows = await this.prisma.escrowTransaction.findMany({
        where: {
          status: {
            in: [EscrowStatus.DELIVERED, EscrowStatus.DISPATCHED],
          },
          partner: { status: PartnerStatus.ACTIVE },
        },
        select: {
          id: true,
          status: true,
          dispatchedAt: true,
          deliveredAt: true,
          metadata: true,
          partner: { select: { id: true, code: true, name: true, status: true } },
        },
        orderBy: [{ updatedAt: 'asc' }],
        take: batchSize,
      });

      let processed = 0;
      for (const escrow of escrows) {
        const strategy = resolveEscrowStrategyFromMetadata(escrow.metadata);
        if (strategy === EscrowStrategy.SERVICES_MILESTONE) {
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
          continue;
        }

        const elapsedFromDeliveredSeconds = Math.max(0, Math.floor((now - escrow.deliveredAt.getTime()) / 1000));
        if (elapsedFromDeliveredSeconds < standardInspectionWindowSeconds) {
          continue;
        }

        await this.escrowService.releasePayment({
          partner: partnerContext,
          transactionId: escrow.id,
          idempotencyKey: `auto-release-${strategy.toLowerCase()}-${escrow.id}`,
          source: 'SYSTEM_AUTORELEASE',
        });
        processed += 1;
      }

      if (processed > 0) {
        this.logger.log(
          `Auto-release por janela de inspecao executado. processados=${processed} janelaPadraoSegundos=${standardInspectionWindowSeconds} janelaDigitalSegundos=${digitalAutoReleaseSeconds}`,
        );
      }
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de janela de inspecao.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no worker de janela de inspecao: ${message}`);
    } finally {
      this.isRunning = false;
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
