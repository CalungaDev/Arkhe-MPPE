import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EscrowModule } from '../escrow/escrow.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentInstructionModule } from '../payment-instruction/payment-instruction.module';
import { PaymentInstructionReconciliationWorker } from './application/payment-instruction-reconciliation.worker';
import { PaymentInstructionReconciliationService } from './application/payment-instruction-reconciliation.service';
import { InboxRetryWorker } from './application/inbox-retry.worker';
import { InboxService } from './application/inbox.service';
import { OutboxService } from './application/outbox.service';
import { WebhookDispatcherWorker } from './application/webhook-dispatcher.worker';
import { WebhookReceiver } from './application/webhook-receiver.service';
import { InboxRepository } from './infrastructure/inbox.repository';
import { OutboxRepository } from './infrastructure/outbox.repository';
import { WebhookSecurityEventRepository } from './infrastructure/webhook-security-event.repository';
// Reativar quando: admin dashboard disponivel para gestao de inbox events
// import { InboxAdminController } from './interfaces/inbox-admin.controller';
// Reativar quando: admin dashboard disponivel para gestao de outbox events
// import { OutboxAdminController } from './interfaces/outbox-admin.controller';
// Reativar quando: admin dashboard disponivel para gestao do sandbox PSP
// import { SandboxPspAdminController } from './interfaces/sandbox-psp-admin.controller';
import { WebhooksController } from './interfaces/webhooks.controller';
import { WebhookThrottlerGuard } from './interfaces/webhook-throttler.guard';

@Module({
  imports: [EscrowModule, AuthModule, PaymentsModule, PaymentInstructionModule],
  controllers: [
    WebhooksController,
    // Reativar quando: admin dashboard disponivel
    // OutboxAdminController, InboxAdminController, SandboxPspAdminController,
  ],
  providers: [
    WebhookThrottlerGuard,
    WebhookReceiver,
    OutboxRepository,
    InboxRepository,
    WebhookSecurityEventRepository,
    OutboxService,
    // Worker formal para despacho de webhooks/outbox (novo nome).
    WebhookDispatcherWorker,
    InboxService,
    InboxRetryWorker,
    PaymentInstructionReconciliationWorker,
    PaymentInstructionReconciliationService,
  ],
  exports: [WebhookReceiver, OutboxService, InboxService],
})
export class WebhooksModule {}
