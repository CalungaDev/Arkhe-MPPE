import { ConfigService } from '@nestjs/config';
import { InboxEventStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { createHmac } from 'crypto';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';
import { EscrowService } from '../../escrow/application/escrow.service';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { WebhookSecurityEventRepository } from '../infrastructure/webhook-security-event.repository';
import { WebhooksService } from './webhooks.service';

describe('WebhooksService Concurrency', () => {
  it('dois webhooks duplicados com o mesmo providerEventId devem processar apenas uma vez', async () => {
    const processedIds = new Set<string>();

    const prisma = {
      paymentInstruction: {
        findFirst: jest.fn(async () => ({
          id: '57f4f930-75e4-4cf0-99ec-8e247237741a',
          partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
          transactionId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          type: PaymentInstructionType.RELEASE,
          providerCode: 'AKI',
          amountMinor: 1000n,
          currency: 'AOA',
          providerReference: 'aki_release_ref_1',
          transaction: {
            id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          },
        })),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          partner: {
            findFirst: jest.fn(async () => ({
              id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
              code: 'partner-1',
              name: 'Partner 1',
              status: PartnerStatus.ACTIVE,
            })),
          },
          inboxEvent: {
            update: jest.fn(async () => ({})),
          },
        }),
      ),
    };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'WEBHOOK_PROVIDER_AKI_SECRET') {
          return 'secret_aki';
        }
        if (key === 'WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS') {
          return '300';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const escrowService = {
      confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const inboxRepository = {
      createPending: jest.fn(async (payload: { providerEventId: string }) => {
        if (processedIds.has(payload.providerEventId)) {
          return null;
        }
        processedIds.add(payload.providerEventId);
        return {
          id: 'inbox-1',
          status: InboxEventStatus.PENDING,
        };
      }),
      markFailed: jest.fn(),
    } as unknown as InboxRepository;

    const webhookSecurityEventRepository = {
      create: jest.fn(),
    } as unknown as WebhookSecurityEventRepository;
    const secretsProvider = {
      getSecret: jest.fn(async (_name: string) => 'secret_aki'),
      signDigest: jest.fn(),
      verifySignature: jest.fn(),
    } as unknown as SecretsProvider;

    const service = new WebhooksService(
      prisma as never,
      configService,
      escrowService,
      inboxRepository,
      webhookSecurityEventRepository,
      secretsProvider,
    );

    const event = {
      providerCode: 'AKI',
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      eventType: 'payment.release.succeeded',
      transactionId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      paymentInstructionId: '57f4f930-75e4-4cf0-99ec-8e247237741a',
      instructionType: PaymentInstructionType.RELEASE,
      instructionStatus: PaymentInstructionStatus.SUCCEEDED,
      providerReference: 'aki_release_ref_1',
      amountMinor: '1000',
      currency: 'AOA',
      occurredAt: '2026-05-26T12:30:45.000Z',
      providerEventId: 'evt-dup',
    };
    const raw = JSON.stringify(event);
    const timestamp = `${Math.floor(Date.now() / 1000)}`;
    const signature = createHmac('sha256', 'secret_aki')
      .update(`${timestamp}.${raw}`)
      .digest('hex');

    const invoke = () =>
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        providerEventId: 'evt-dup',
        providerTimestamp: timestamp,
        signature: `v1=${signature}`,
        rawBody: Buffer.from(raw, 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      });

    const [first, second] = await Promise.all([invoke(), invoke()]);
    const ignoredCount = [first, second].filter((entry) => 'ignored' in entry && entry.ignored === true).length;

    expect(ignoredCount).toBe(1);
    expect((escrowService.confirmPaymentInstructionFromWebhookWithinTransaction as jest.Mock).mock.calls.length).toBe(1);
  });
});
