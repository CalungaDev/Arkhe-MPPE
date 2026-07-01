import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EscrowModule } from '../escrow/escrow.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentInstructionModule } from '../payment-instruction/payment-instruction.module';
import { InternalOperationsAuthGuard } from '../../common/guards/internal-operations-auth.guard';
import { ReconciliationService } from './application/reconciliation.service';
import { ReconciliationWorker } from './application/reconciliation.worker';
import { ReconciliationRepository } from './infrastructure/reconciliation.repository';
// Reativar quando: admin dashboard disponivel para gestao de reconciliacao
// import { ReconciliationAdminController } from './interfaces/reconciliation-admin.controller';

@Module({
  imports: [AuthModule, EscrowModule, PaymentsModule, PaymentInstructionModule],
  controllers: [
    // Reativar quando: admin dashboard disponivel para gestao de reconciliacao
    // ReconciliationAdminController,
  ],
  providers: [ReconciliationRepository, ReconciliationService, ReconciliationWorker, InternalOperationsAuthGuard],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}
