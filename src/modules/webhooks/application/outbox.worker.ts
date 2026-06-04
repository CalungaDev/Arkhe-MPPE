import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OutboxService } from './outbox.service';
import { readOutboxWorkerConfig } from './operational.config';

@Injectable()
export class OutboxWorker {
  private readonly logger = new Logger(OutboxWorker.name);
  private readonly workerName = 'outbox';
  private isRunning = false;
  private lastRunAtMs = 0;
  private readonly workerId: string;

  constructor(
    private readonly outboxService: OutboxService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
  ) {
    const config = readOutboxWorkerConfig(this.configService);
    this.workerId = config.workerId?.trim() || `${hostname()}:${process.pid}`;
  }

  @Cron(CronExpression.EVERY_SECOND)
  async handleTick(): Promise<void> {
    const config = readOutboxWorkerConfig(this.configService);
    if (!config.enabled) {
      return;
    }

    const now = Date.now();
    const intervalMs = config.intervalMs;
    if (now - this.lastRunAtMs < intervalMs) {
      return;
    }

    if (this.isRunning) {
      this.logger.warn('Processamento do outbox ainda em execucao. Aguardando proximo ciclo.');
      return;
    }

    this.isRunning = true;

    try {
      const { processedCount, deadLetterCount, backlog } = await this.outboxService.processPendingEvents(this.workerId);
      if (processedCount > 0 || deadLetterCount > 0) {
        this.logger.log(
          `OutboxWorker ciclo concluido. workerId=${this.workerId} processados=${processedCount} deadLetter=${deadLetterCount} backlog=${backlog}`,
        );
      }
      this.workerHeartbeatService.recordSuccess(this.workerName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de outbox.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no worker de outbox: ${message}`);
    } finally {
      this.isRunning = false;
      this.lastRunAtMs = Date.now();
    }
  }
}
