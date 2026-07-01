import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { LedgerModule } from '../ledger/ledger.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentInstructionModule } from '../payment-instruction/payment-instruction.module';
import { EscrowInspectionWindowWorker } from './application/escrow-inspection-window.worker';
import { DepositExpirationWorker } from './application/deposit-expiration.worker';
import { EscrowAutoReleaseWorker } from './application/escrow-auto-release.worker';
import { EscrowProviderResolutionService } from './application/services/escrow-provider-resolution.service';
import { EscrowTransitionService } from './application/services/escrow-transition.service';
import { LedgerPostingService } from './application/services/ledger-posting.service';
import { ReleasePolicyService } from './application/services/release-policy.service';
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
import { EscrowPolicyRepository } from './infrastructure/adapters/escrow-policy.repository';
import { EscrowEvidenceRepository } from './infrastructure/adapters/escrow-evidence.repository';
import { InspectionSessionRepository } from './infrastructure/adapters/inspection-session.repository';
import { EscrowPolicyEngine } from './domain/policy/escrow-policy-engine';
import { EscrowDecisionEngine } from './domain/decision-engine/escrow-decision-engine';
import { TimelineService } from './application/services/timeline.service';
// Reativar quando: admin dashboard disponivel para gestao de politicas de escrow
// import { EscrowPolicyController } from './interfaces/escrow-policy.controller';
import { EscrowController } from './interfaces/escrow.controller';
// Admin minimo ativo: resolve-dispute, reset-otp-lock, verify-ledger-chain
import { EscrowAdminController } from './interfaces/escrow-admin.controller';

@Module({
  imports: [AuthModule, AuditModule, LedgerModule, PaymentInstructionModule, PaymentsModule],
  controllers: [
    EscrowController,
    // Reativar quando: admin dashboard disponivel
    EscrowAdminController,
    // EscrowPolicyController,
  ],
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
    DepositExpirationWorker,
    EscrowAutoReleaseWorker,
    ReleasePolicyService,
    EscrowEvidenceRepository,
    InspectionSessionRepository,
    EscrowPolicyEngine,
    EscrowDecisionEngine,
    TimelineService,
    CreateEscrowUseCase,
    RequestReleaseUseCase,
    RequestRefundUseCase,
    TransitionEscrowStatusUseCase,
    ResolveDisputeUseCase,
    EscrowPolicyRepository,
    ResetDeliveryOtpLockUseCase,
  ],
  exports: [EscrowService],
})
export class EscrowModule {}
