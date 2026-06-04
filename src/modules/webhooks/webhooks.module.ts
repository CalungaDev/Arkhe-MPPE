import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EscrowModule } from '../escrow/escrow.module';
import { PaymentsModule } from '../payments/payments.module';
import { InboxRetryWorker } from './application/inbox-retry.worker';
import { DemoWebhookSinkService } from './application/demo-webhook-sink.service';
import { InboxService } from './application/inbox.service';
import { OutboxService } from './application/outbox.service';
import { OutboxWorker } from './application/outbox.worker';
import { WebhookDispatcherWorker } from './application/webhook-dispatcher.worker';
import { WebhooksService } from './application/webhooks.service';
import { InboxRepository } from './infrastructure/inbox.repository';
import { OutboxRepository } from './infrastructure/outbox.repository';
import { WebhookSecurityEventRepository } from './infrastructure/webhook-security-event.repository';
import { InboxAdminController } from './interfaces/inbox-admin.controller';
import { OutboxAdminController } from './interfaces/outbox-admin.controller';
import { SandboxPspAdminController } from './interfaces/sandbox-psp-admin.controller';
import { DemoWebhookSinkController } from './interfaces/demo-webhook-sink.controller';
import { WebhooksController } from './interfaces/webhooks.controller';

@Module({
  imports: [EscrowModule, AuthModule, PaymentsModule],
  controllers: [WebhooksController, OutboxAdminController, InboxAdminController, SandboxPspAdminController, DemoWebhookSinkController],
  providers: [
    WebhooksService,
    DemoWebhookSinkService,
    OutboxRepository,
    InboxRepository,
    WebhookSecurityEventRepository,
    OutboxService,
    // Mantido para compatibilidade: OutboxWorker foi o worker original.
    OutboxWorker,
    // Worker formal para despacho de webhooks/outbox (novo nome).
    WebhookDispatcherWorker,
    InboxService,
    InboxRetryWorker,
  ],
  exports: [WebhooksService, OutboxService, InboxService],
})
export class WebhooksModule {}
