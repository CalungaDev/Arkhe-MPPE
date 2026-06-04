import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentInstructionReconciliationService } from './payment-instruction-reconciliation.service';

@Injectable()
export class PaymentInstructionReconciliationWorker {
  private readonly logger = new Logger(PaymentInstructionReconciliationWorker.name);
  private isRunning = false;

  constructor(
    private readonly reconciliationService: PaymentInstructionReconciliationService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleTick(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Reconciliacao de payment instructions ainda em execucao. Aguardando proximo ciclo.');
      return;
    }

    this.isRunning = true;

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
    }
  }
}
