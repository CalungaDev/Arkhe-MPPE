import { Injectable, Logger } from '@nestjs/common';
import { GracefulShutdownService, GracefulShutdownWorker } from '../../../common/graceful-shutdown/graceful-shutdown.service';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentInstructionReconciliationService } from './payment-instruction-reconciliation.service';

@Injectable()
export class PaymentInstructionReconciliationWorker implements GracefulShutdownWorker {
  private readonly logger = new Logger(PaymentInstructionReconciliationWorker.name);
  readonly workerName = 'payment-instruction-reconciliation';
  private isRunning = false;
  private currentRunPromise: Promise<void> | undefined;

  constructor(
    private readonly reconciliationService: PaymentInstructionReconciliationService,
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
    if (this.isRunning || this.gracefulShutdownService.isShuttingDown) {
      this.logger.warn('Reconciliacao de payment instructions ainda em execucao. Aguardando proximo ciclo.');
      return;
    }

    this.isRunning = true;
    this.currentRunPromise = (async () => {
    try {
      const stats = await this.reconciliationService.reconcileBatch();
      if (stats.scanned > 0) {
        this.logger.log(
          `Reconciliacao PSP: analisadas=${stats.scanned} succeeded=${stats.succeeded} failedConfirmadas=${stats.failedConfirmed} unknown=${stats.unknown} notFound=${stats.notFound}.`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido na reconciliacao PSP.';
      this.logger.error(`Falha na reconciliacao PSP: ${message}`);
    } finally {
      this.isRunning = false;
      this.currentRunPromise = undefined;
    }
    })();
    await this.currentRunPromise;
  }
}
