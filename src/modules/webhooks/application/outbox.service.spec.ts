import { ConfigService } from '@nestjs/config';
import { OutboxEventStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { OutboxRepository } from '../infrastructure/outbox.repository';
import { OutboxService } from './outbox.service';

describe('OutboxService', () => {
  const buildEvent = () => ({
    id: 'outbox-1',
    partnerId: 'partner-1',
    transactionId: 'trx-1',
    aggregateType: 'PAYMENT_INSTRUCTION',
    aggregateId: 'pi-1',
    eventType: 'payment_instruction.dispatch',
    payload: { paymentInstructionId: 'pi-1' },
    status: OutboxEventStatus.PROCESSING,
    attempts: 0,
    maxAttempts: 10,
    nextAttemptAt: null,
    lockedAt: new Date(),
    lockedBy: 'worker-a',
    lastError: null,
    publishedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    partner: {
      id: 'partner-1',
      webhookUrl: 'https://partner.example/webhooks',
      webhookSecret: 'whsec_test_123',
    },
  });

  it('timeout no PSP deve classificar instrucao como UNKNOWN e evitar falha definitiva', async () => {
    const event = buildEvent();
    const updateSpy = jest.fn(async () => ({}));

    const outboxRepository = {
      claimPendingBatch: jest.fn(async () => [event]),
      markSent: jest.fn(async () => true),
      markFailure: jest.fn(async () => ({ updated: true, deadLettered: false })),
      countBacklog: jest.fn(async () => 0),
    } as unknown as OutboxRepository;

    const prisma = {
      paymentInstruction: {
        findFirst: jest.fn(async () => ({
          id: 'pi-1',
          partnerId: 'partner-1',
          transactionId: 'trx-1',
          type: PaymentInstructionType.RELEASE,
          status: PaymentInstructionStatus.PENDING,
          amountMinor: 1000n,
          currency: 'AOA',
          providerCode: 'mock',
          providerReference: null,
          idempotencyKey: 'release:trx-1',
        })),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          paymentInstruction: {
            update: updateSpy,
          },
        }),
      ),
    } as unknown as PrismaService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_CLAIM_BATCH_SIZE') return '20';
        if (key === 'OUTBOX_LEASE_SECONDS') return '60';
        if (key === 'OUTBOX_RETRY_BASE_SECONDS') return '30';
        if (key === 'OUTBOX_RETRY_MAX_SECONDS') return '1800';
        return undefined;
      }),
    } as unknown as ConfigService;

    const paymentOrchestrator = {
      dispatchInstruction: jest.fn(async () => {
        throw new Error('timeout');
      }),
    } as unknown as PaymentOrchestratorService;

    const partnerWebhookSecretCryptoService = {
      decrypt: jest.fn(async (value: string) => value),
    } as unknown as PartnerWebhookSecretCryptoService;

    const service = new OutboxService(
      outboxRepository,
      prisma,
      configService,
      paymentOrchestrator,
      partnerWebhookSecretCryptoService,
    );

    const before = Date.now();
    const result = await service.processPendingEvents('worker-a');

    expect(result.processedCount).toBe(1);
    expect(result.deadLetterCount).toBe(0);
    expect(result.backlog).toBe(0);
    expect((outboxRepository.markFailure as jest.Mock).mock.calls.length).toBe(0);
    expect((outboxRepository.markSent as jest.Mock).mock.calls.length).toBe(1);
    expect(updateSpy).toHaveBeenCalled();

    const updatePayload = ((updateSpy as jest.Mock).mock.calls[0]?.[0] ?? null) as
      | {
          where: { id: string };
          data: { status: PaymentInstructionStatus; failureCode: string };
        }
      | null;
    expect(updatePayload).not.toBeNull();
    expect(updatePayload?.where.id).toBe('pi-1');
    expect(updatePayload?.data.status).toBe(PaymentInstructionStatus.UNKNOWN);
    expect(updatePayload?.data.failureCode).toBe('PROVIDER_DISPATCH_TIMEOUT');
    expect(before).toBeLessThanOrEqual(Date.now());
  });

  it('dois workers concorrentes nao devem despachar duas vezes a mesma payment instruction', async () => {
    const event = buildEvent();
    const claimed = new Set<string>();

    const outboxRepository = {
      claimPendingBatch: jest.fn(async ({ workerId }: { workerId: string }) => {
        const key = `${event.id}:${workerId}`;
        if (claimed.size > 0 || claimed.has(key)) {
          return [];
        }
        claimed.add(key);
        return [event];
      }),
      markSent: jest.fn(async () => true),
      markFailure: jest.fn(async () => ({ updated: true, deadLettered: false })),
      countBacklog: jest.fn(async () => 0),
    } as unknown as OutboxRepository;

    const prisma = {
      paymentInstruction: {
        findFirst: jest.fn(async () => ({
          id: 'pi-1',
          partnerId: 'partner-1',
          transactionId: 'trx-1',
          type: PaymentInstructionType.RELEASE,
          status: PaymentInstructionStatus.PENDING,
          amountMinor: 1000n,
          currency: 'AOA',
          providerCode: 'mock',
          providerReference: null,
          idempotencyKey: 'release:trx-1',
        })),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          paymentInstruction: {
            update: jest.fn(async () => ({})),
          },
        }),
      ),
    } as unknown as PrismaService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_CLAIM_BATCH_SIZE') return '20';
        if (key === 'OUTBOX_LEASE_SECONDS') return '60';
        if (key === 'OUTBOX_RETRY_BASE_SECONDS') return '30';
        if (key === 'OUTBOX_RETRY_MAX_SECONDS') return '1800';
        return undefined;
      }),
    } as unknown as ConfigService;

    const paymentOrchestrator = {
      dispatchInstruction: jest.fn(async () => ({
        success: true,
        providerReference: 'prov-1',
      })),
    } as unknown as PaymentOrchestratorService;

    const partnerWebhookSecretCryptoService = {
      decrypt: jest.fn(async (value: string) => value),
    } as unknown as PartnerWebhookSecretCryptoService;

    const service = new OutboxService(
      outboxRepository,
      prisma,
      configService,
      paymentOrchestrator,
      partnerWebhookSecretCryptoService,
    );

    await Promise.all([
      service.processPendingEvents('worker-a'),
      service.processPendingEvents('worker-b'),
    ]);

    expect((paymentOrchestrator.dispatchInstruction as jest.Mock).mock.calls.length).toBe(1);
    expect((outboxRepository.markSent as jest.Mock).mock.calls.length).toBe(1);
  });
});
