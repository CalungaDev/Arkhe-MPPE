import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { InboxService } from './inbox.service';
import { readInboxRetryWorkerConfig } from './operational.config';

@Injectable()
export class InboxRetryWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(InboxRetryWorker.name);
  readonly workerName = 'inbox-retry';
  private currentRunPromise: Promise<void> | undefined;
  private readonly workerId: string;
  private isRunning = false;
  private lastRunAtMs = 0;

  constructor(
    private readonly inboxService: InboxService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const config = readInboxRetryWorkerConfig(this.configService);
    this.workerId = config.workerId?.trim() || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    if (this.currentRunPromise) {
      await this.currentRunPromise;
    }
  }

  @Cron(CronExpression.EVERY_SECOND)
  async handleTick(): Promise<void> {
    const config = readInboxRetryWorkerConfig(this.configService);
    if (!config.enabled) {
      return;
    }

    const now = Date.now();
    const intervalMs = config.intervalMs;
    if (now - this.lastRunAtMs < intervalMs) {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('InboxRetryWorker ainda em execucao. Aguardando proximo ciclo.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
      try {
        const result = await this.inboxService.processFailedEvents(this.workerId);
        if (result.processedCount > 0 || result.deadLetterCount > 0) {
          this.logger.log(
            `InboxRetryWorker ciclo concluido. workerId=${this.workerId} processados=${result.processedCount} deadLetter=${result.deadLetterCount} backlog=${result.backlog}`,
          );
        }
        this.workerHeartbeatService.recordSuccess(this.workerName);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erro desconhecido no worker de retry da inbox.';
        this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
        this.logger.error(`Falha no worker de retry da inbox: ${message}`);
      } finally {
        this.isRunning = false;
        this.lastRunAtMs = Date.now();
        this.currentRunPromise = undefined;
      }
    })();
    await this.currentRunPromise;
  }
}
