import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { ReconciliationService } from './reconciliation.service';
import { readReconciliationWorkerConfig } from './reconciliation-operational.config';

@Injectable()
export class ReconciliationWorker {
  private readonly logger = new Logger(ReconciliationWorker.name);
  private readonly workerName = 'reconciliation';
  private isRunning = false;

  constructor(
    private readonly reconciliationService: ReconciliationService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    const config = readReconciliationWorkerConfig(this.configService);
    if (!config.enabled) {
      return;
    }

    if (this.isRunning) {
      this.logger.warn('ReconciliationWorker ainda em execucao; ciclo ignorado para evitar concorrencia local.');
      return;
    }

    this.isRunning = true;

    try {
      const result = await this.reconciliationService.reconcileUnknownInstructionsBatch();
      if (result.scannedInstructions > 0) {
        this.logger.log(
          `ReconciliationWorker processou UNKNOWN. instrucoes=${result.scannedInstructions} runs=${result.runs}`,
        );
      }
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro inesperado no reconciliation worker.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no reconciliation worker: ${message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
