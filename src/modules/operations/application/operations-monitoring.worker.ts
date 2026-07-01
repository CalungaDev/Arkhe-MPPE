import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OperationsMonitoringService } from './operations-monitoring.service';
import { readOperationsMonitoringConfig } from './operations-monitoring.config';

@Injectable()
export class OperationsMonitoringWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(OperationsMonitoringWorker.name);
  readonly workerName = 'operations-monitoring';
  private currentRunPromise: Promise<void> | undefined;
  private isRunning = false;

  constructor(
    private readonly operationsMonitoringService: OperationsMonitoringService,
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
    const config = readOperationsMonitoringConfig(this.configService);
    if (!config.workerEnabled) {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('OperationsMonitoringWorker ainda em execucao; ciclo ignorado.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      await this.operationsMonitoringService.runAlertingCycle();
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de alerting operacional.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no OperationsMonitoringWorker: ${message}`);
    } finally {
      this.isRunning = false;
      this.currentRunPromise = undefined;
    }
    })();
    await this.currentRunPromise;
  }
}
