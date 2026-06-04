import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EscrowModule } from '../escrow/escrow.module';
import { PaymentsModule } from '../payments/payments.module';
import { InternalOperationsAuthGuard } from '../../common/guards/internal-operations-auth.guard';
import { ReconciliationService } from './application/reconciliation.service';
import { ReconciliationWorker } from './application/reconciliation.worker';
import { ReconciliationRepository } from './infrastructure/reconciliation.repository';
import { ReconciliationAdminController } from './interfaces/reconciliation-admin.controller';

@Module({
  imports: [AuthModule, EscrowModule, PaymentsModule],
  controllers: [ReconciliationAdminController],
  providers: [ReconciliationRepository, ReconciliationService, ReconciliationWorker, InternalOperationsAuthGuard],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}
