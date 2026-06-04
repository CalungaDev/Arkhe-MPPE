import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { LedgerModule } from '../ledger/ledger.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentInstructionModule } from '../payment-instruction/payment-instruction.module';
import { EscrowInspectionWindowWorker } from './application/escrow-inspection-window.worker';
import { EscrowProviderResolutionService } from './application/services/escrow-provider-resolution.service';
import { EscrowTransitionService } from './application/services/escrow-transition.service';
import { LedgerPostingService } from './application/services/ledger-posting.service';
import { PaymentInstructionOrchestrator } from './application/services/payment-instruction-orchestrator.service';
import { EscrowService } from './application/escrow.service';
import { DepositConfirmationUseCase } from './application/use-cases/deposit-confirmation.use-case';
import { DisputeUseCase } from './application/use-cases/dispute.use-case';
import { RefundPaymentUseCase } from './application/use-cases/refund-payment.use-case';
import { ReleasePaymentUseCase } from './application/use-cases/release-payment.use-case';
import { CreateEscrowUseCase } from './application/use-cases/create-escrow.use-case';
import { RequestRefundUseCase } from './application/use-cases/request-refund.use-case';
import { RequestReleaseUseCase } from './application/use-cases/request-release.use-case';
import { ResetDeliveryOtpLockUseCase } from './application/use-cases/reset-delivery-otp-lock.use-case';
import { ResolveDisputeUseCase } from './application/use-cases/resolve-dispute.use-case';
import { TransitionEscrowStatusUseCase } from './application/use-cases/transition-escrow-status.use-case';
import { EscrowRepository } from './infrastructure/escrow.repository';
import { EscrowController } from './interfaces/escrow.controller';
import { EscrowAdminController } from './interfaces/escrow-admin.controller';

@Module({
  imports: [AuthModule, AuditModule, LedgerModule, PaymentInstructionModule, PaymentsModule],
  controllers: [EscrowController, EscrowAdminController],
  providers: [
    EscrowService,
    EscrowProviderResolutionService,
    LedgerPostingService,
    EscrowTransitionService,
    PaymentInstructionOrchestrator,
    DepositConfirmationUseCase,
    ReleasePaymentUseCase,
    RefundPaymentUseCase,
    DisputeUseCase,
    EscrowRepository,
    EscrowInspectionWindowWorker,
    CreateEscrowUseCase,
    RequestReleaseUseCase,
    RequestRefundUseCase,
    TransitionEscrowStatusUseCase,
    ResolveDisputeUseCase,
    ResetDeliveryOtpLockUseCase,
  ],
  exports: [EscrowService],
})
export class EscrowModule {}
