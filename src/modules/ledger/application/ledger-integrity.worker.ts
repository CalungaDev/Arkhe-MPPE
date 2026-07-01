import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { hostname } from 'os';
import { resolveErrorCode } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { LedgerVerificationService } from './ledger-verification.service';

@Injectable()
export class LedgerIntegrityWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(LedgerIntegrityWorker.name);
  readonly workerName = 'ledger-integrity';
  private currentRunPromise: Promise<void> | undefined;
  private isRunning = false;
  private readonly workerId: string;

  constructor(
    private readonly ledgerVerificationService: LedgerVerificationService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly gracefulShutdownService: GracefulShutdownService,
  ) {
    const configuredId = this.configService.get<string>('LEDGER_INTEGRITY_WORKER_ID')?.trim();
    this.workerId = configuredId || `${hostname()}:${process.pid}`;
    this.gracefulShutdownService.register(this);
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    if (this.currentRunPromise) {
      await this.currentRunPromise;
    }
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleTick(): Promise<void> {
    const enabled = (this.configService.get<string>('LEDGER_INTEGRITY_WORKER_ENABLED') ?? 'true').toLowerCase();
    if (enabled !== 'true') {
      return;
    }

    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('LedgerIntegrityWorker ainda em execucao; ciclo ignorado.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      const limit = this.getPositiveIntConfig('LEDGER_INTEGRITY_BATCH_SIZE', 100);
      const result = await this.ledgerVerificationService.verifyRecentTransactions(limit);

      if (result.scanned > 0) {
        this.logger.log(
          `LedgerIntegrityWorker concluido. workerId=${this.workerId} scanned=${result.scanned} valid=${result.valid} corrupted=${result.corrupted} errors=${result.errors}`,
        );
      }

      if (result.corrupted > 0) {
        const corruptedIds = result.results
          .filter((r) => r.errorCode === 'LEDGER_CHAIN_INTEGRITY_FAILED')
          .map((r) => r.transactionId);
        this.logger.error(
          `ALERTA_CRITICO: Hash chain do ledger corrompida. workerId=${this.workerId} corruptedCount=${result.corrupted} corruptedTransactions=[${corruptedIds.join(', ')}]`,
        );
        this.workerHeartbeatService.recordFailure(this.workerName, 'LEDGER_CHAIN_INTEGRITY_FAILED');
      } else {
        this.workerHeartbeatService.recordSuccess(this.workerName);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido no verificador de integridade do ledger.';
      this.workerHeartbeatService.recordFailure(this.workerName, resolveErrorCode(error));
      this.logger.error(`Falha no LedgerIntegrityWorker: ${message}`);
    } finally {
      this.isRunning = false;
      this.currentRunPromise = undefined;
    }
    })();
    await this.currentRunPromise;
  }

  private getPositiveIntConfig(key: string, fallback: number): number {
    const parsed = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return Math.floor(parsed);
  }
}
