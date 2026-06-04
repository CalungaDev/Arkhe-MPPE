import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OperationsMonitoringService } from './operations-monitoring.service';
import { readOperationsMonitoringConfig } from './operations-monitoring.config';

@Injectable()
export class OperationsMonitoringWorker {
  private readonly logger = new Logger(OperationsMonitoringWorker.name);
  private readonly workerName = 'operations-monitoring';
  private isRunning = false;

  constructor(
    private readonly operationsMonitoringService: OperationsMonitoringService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    const config = readOperationsMonitoringConfig(this.configService);
    if (!config.workerEnabled) {
      return;
    }

    if (this.isRunning) {
      this.logger.warn('OperationsMonitoringWorker ainda em execucao; ciclo ignorado.');
      return;
    }

    this.isRunning = true;

    try {
      await this.operationsMonitoringService.runAlertingCycle();
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de alerting operacional.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no OperationsMonitoringWorker: ${message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
