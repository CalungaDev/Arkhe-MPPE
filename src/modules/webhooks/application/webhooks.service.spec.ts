import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InboxEventStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { createHmac } from 'crypto';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';
import { EscrowService } from '../../escrow/application/escrow.service';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { WebhookSecurityEventRepository } from '../infrastructure/webhook-security-event.repository';
import { WebhooksService } from './webhooks.service';

describe('WebhooksService', () => {
  const partnerId = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const transactionId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
  const paymentInstructionId = '57f4f930-75e4-4cf0-99ec-8e247237741a';
  const providerEventId = 'evt_01JAK6FNG76C1M9E38Y0A7B9M8';

  function buildEvent(overrides?: Record<string, unknown>) {
    return {
      providerEventId,
      providerCode: 'AKI',
      partnerId,
      eventType: 'payment.release.succeeded',
      transactionId,
      paymentInstructionId,
      instructionType: PaymentInstructionType.RELEASE,
      instructionStatus: PaymentInstructionStatus.SUCCEEDED,
      providerReference: 'aki_release_ref_1',
      amountMinor: '1000',
      currency: 'AOA',
      occurredAt: '2026-05-26T12:30:45.000Z',
      ...overrides,
    };
  }

  function buildService(options?: {
    instruction?: {
      id: string;
      partnerId: string;
      transactionId: string;
      type: PaymentInstructionType;
      providerCode: string;
      amountMinor: bigint;
      currency: string;
      providerReference: string | null;
    } | null;
    inboxEvent?: unknown;
  }) {
    const instruction = options?.instruction ?? {
      id: paymentInstructionId,
      partnerId,
      transactionId,
      type: PaymentInstructionType.RELEASE,
      providerCode: 'AKI',
      amountMinor: 1000n,
      currency: 'AOA',
      providerReference: 'aki_release_ref_1',
    };

    const prisma = {
      paymentInstruction: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; partnerId: string; transactionId: string } }) => {
          if (!instruction) {
            return null;
          }

          if (
            instruction.id !== where.id ||
            instruction.partnerId !== where.partnerId ||
            instruction.transactionId !== where.transactionId
          ) {
            return null;
          }

          return {
            ...instruction,
            transaction: {
              id: instruction.transactionId,
            },
          };
        }),
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          partner: {
            findFirst: jest.fn(async () => ({
              id: partnerId,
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
      createPending: jest.fn(async () =>
        options && Object.prototype.hasOwnProperty.call(options, 'inboxEvent')
          ? options.inboxEvent
          : { id: 'inbox-1', status: InboxEventStatus.PENDING },
      ),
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

    return {
      service,
      prisma,
      inboxRepository,
      escrowService,
      webhookSecurityEventRepository,
    };
  }

  function signEvent(event: ReturnType<typeof buildEvent>, timestamp: string): string {
    return createHmac('sha256', 'secret_aki')
      .update(`${timestamp}.${JSON.stringify(event)}`)
      .digest('hex');
  }

  it('nao deve consumir idempotencia quando assinatura e invalida', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent();

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: `${Math.floor(Date.now() / 1000)}`,
        signature: 'v1=assinatura_invalida',
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar partnerId invalido antes de consultar o banco', async () => {
    const { service, inboxRepository, prisma } = buildService();
    const event = buildEvent();

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId: 'partner-invalido',
        providerEventId,
        providerTimestamp: `${Math.floor(Date.now() / 1000)}`,
        signature: 'v1=assinatura_invalida',
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((prisma.paymentInstruction.findFirst as jest.Mock).mock.calls.length).toBe(0);
  });

  it('deve rejeitar webhook fora da janela de replay sem consumir idempotencia', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent();
    const staleTimestamp = `${Math.floor(Date.now() / 1000) - 3600}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: staleTimestamp,
        signature: `v1=${signEvent(event, staleTimestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve deduplicar evento valido por partner+provider+providerEventId', async () => {
    const { service, inboxRepository, prisma } = buildService({ inboxEvent: null });
    const event = buildEvent();
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    const result = await service.receiveProviderEvent({
      provider: 'aki',
      partnerId,
      providerEventId,
      providerTimestamp: timestamp,
      signature: `v1=${signEvent(event, timestamp)}`,
      rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
      event,
      context: { ipAddress: '10.0.0.1' },
    });

    expect(result).toEqual({
      received: true,
      ignored: true,
      provider: 'aki',
      providerEventId,
      message: 'Evento de webhook duplicado ignorado por idempotencia.',
    });
    expect((prisma.$transaction as jest.Mock).mock.calls.length).toBe(0);
    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar webhook com amount divergente', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent({ amountMinor: '1001' });
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: timestamp,
        signature: `v1=${signEvent(event, timestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar webhook com currency divergente', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent({ currency: 'USD' });
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: timestamp,
        signature: `v1=${signEvent(event, timestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar webhook com providerCode divergente', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent({ providerCode: 'PAYPAY' });
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: timestamp,
        signature: `v1=${signEvent(event, timestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar webhook com transactionId divergente', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent({ transactionId: 'f47ac10b-58cc-4372-a567-0e02b2c3d470' });
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: timestamp,
        signature: `v1=${signEvent(event, timestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar quando x-provider-event-id estiver ausente', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent();
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerTimestamp: timestamp,
        signature: `v1=${signEvent(event, timestamp)}`,
        rawBody: Buffer.from(JSON.stringify(event), 'utf8'),
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });

  it('deve rejeitar quando nao houver raw body para verificar assinatura', async () => {
    const { service, inboxRepository, webhookSecurityEventRepository } = buildService();
    const event = buildEvent();
    const timestamp = `${Math.floor(Date.now() / 1000)}`;

    await expect(
      service.receiveProviderEvent({
        provider: 'aki',
        partnerId,
        providerEventId,
        providerTimestamp: timestamp,
        signature: 'v1=00',
        rawBody: undefined,
        event,
        context: { ipAddress: '10.0.0.1' },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect((inboxRepository.createPending as jest.Mock).mock.calls.length).toBe(0);
    expect((webhookSecurityEventRepository.create as jest.Mock).mock.calls.length).toBe(1);
  });
});
