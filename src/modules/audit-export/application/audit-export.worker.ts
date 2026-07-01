import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DomainError } from '../../../common/errors/domain-error';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { AuditExportService } from './audit-export.service';

@Injectable()
export class AuditExportWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(AuditExportWorker.name);
  readonly workerName = 'audit-export';
  private currentRunPromise: Promise<void> | undefined;
  private isRunning = false;

  constructor(
    private readonly auditExportService: AuditExportService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    this.gracefulShutdownService.register(this);
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    if (this.currentRunPromise) {
      await this.currentRunPromise;
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    if (!this.isAutoExportEnabled()) {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('AuditExportWorker ainda em execucao; ciclo ignorado.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      const take = this.getPositiveIntConfig('AUDIT_EXPORT_AUTO_BATCH_TAKE', 1000, 5000);
      const maxBatchesPerCycle = this.getPositiveIntConfig('AUDIT_EXPORT_AUTO_MAX_BATCHES_PER_CYCLE', 3, 20);
      let exportedBatches = 0;

      for (let index = 0; index < maxBatchesPerCycle; index += 1) {
        try {
          await this.auditExportService.runExport({ take });
          exportedBatches += 1;
        } catch (error) {
          if (error instanceof DomainError && error.code === 'AUDIT_EXPORT_EMPTY') {
            break;
          }
          throw error;
        }
      }

      if (exportedBatches > 0) {
        this.logger.log(`AuditExportWorker concluiu ciclo automatico. lotesExportados=${exportedBatches}`);
      }
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Erro desconhecido no export automatico de auditoria.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no AuditExportWorker: ${reason}`);
    } finally {
      this.isRunning = false;
      this.currentRunPromise = undefined;
    }
    })();
    await this.currentRunPromise;
  }

  private isAutoExportEnabled(): boolean {
    const configured = (this.configService.get<string>('AUDIT_EXPORT_AUTO_ENABLED') ?? 'false').trim().toLowerCase();
    return configured === 'true';
  }

  private getPositiveIntConfig(key: string, fallback: number, max: number): number {
    const parsed = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return Math.min(Math.floor(parsed), max);
  }
}
