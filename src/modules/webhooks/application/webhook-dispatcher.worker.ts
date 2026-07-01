import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OutboxService } from './outbox.service';
import { readWebhookDispatcherWorkerConfig } from './operational.config';

@Injectable()
export class WebhookDispatcherWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(WebhookDispatcherWorker.name);
  readonly workerName = 'webhook-dispatcher';
  private currentRunPromise: Promise<void> | undefined;
  private isRunning = false;
  private lastRunAtMs = 0;
  private readonly workerId: string;

  async shutdown(): Promise<void> {
    this.isRunning = false;
    if (this.currentRunPromise) {
      await this.currentRunPromise;
    }
  }

  constructor(
    private readonly outboxService: OutboxService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const config = readWebhookDispatcherWorkerConfig(this.configService);
    this.workerId = config.workerId?.trim() || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  @Cron(CronExpression.EVERY_SECOND)
  async handleTick(): Promise<void> {
    const config = readWebhookDispatcherWorkerConfig(this.configService);
    if (!config.enabled) {
      return;
    }

    const now = Date.now();
    const intervalMs = config.intervalMs;
    if (now - this.lastRunAtMs < intervalMs) {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('Processamento do worker de webhooks ainda em execucao. Aguardando proximo ciclo.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
      try {
        const { processedCount, deadLetterCount, backlog } = await this.outboxService.processPendingEvents(this.workerId);
        if (processedCount > 0 || deadLetterCount > 0) {
          this.logger.log(
            `WebhookDispatcherWorker ciclo concluido. workerId=${this.workerId} processados=${processedCount} deadLetter=${deadLetterCount} backlog=${backlog}`,
          );
        }
        this.workerHeartbeatService.recordSuccess(this.workerName);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de webhooks.';
        this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
        this.logger.error(`Falha no worker de webhooks: ${message}`);
      } finally {
        this.isRunning = false;
        this.lastRunAtMs = Date.now();
        this.currentRunPromise = undefined;
      }
    })();
    await this.currentRunPromise;
  }
}
