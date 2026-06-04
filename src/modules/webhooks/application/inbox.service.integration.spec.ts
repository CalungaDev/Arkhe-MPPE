import { ConfigService } from '@nestjs/config';
import { InboxEventStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { EscrowService } from '../../escrow/application/escrow.service';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { InboxService } from './inbox.service';

describe('InboxService integration', () => {
  it('deve reprocessar InboxEvent FAILED com sucesso', async () => {
    const event = {
      id: '1e915f31-92e5-44fc-a95f-6ddf291ad0ab',
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '4d13f8e3-4ac2-42f4-a6e2-0ac0f4f7b34f',
      provider: 'AKI',
      providerEventId: 'evt-1',
      eventType: 'payment.release.succeeded',
      signature: null,
      signatureValid: true,
      rawPayload: '{}',
      payload: {
        transactionId: '4d13f8e3-4ac2-42f4-a6e2-0ac0f4f7b34f',
        paymentInstructionId: '865e5fb0-1f9c-4820-b53c-0b6af95a36d5',
        instructionType: PaymentInstructionType.RELEASE,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerCode: 'AKI',
        amountMinor: '1000',
        currency: 'AOA',
      },
      status: InboxEventStatus.FAILED,
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAt: null,
      lockedAt: new Date(),
      lockedBy: 'worker-1',
      lastError: 'erro anterior',
      processedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const inboxRepository = {
      claimRetryBatch: jest.fn(async () => [event]),
      markProcessed: jest.fn(async () => true),
      markRetryFailure: jest.fn(async () => ({ updated: true, deadLettered: false })),
      countBacklog: jest.fn(async () => 0),
      listDeadLetter: jest.fn(),
      retryDeadLetter: jest.fn(),
    } as unknown as InboxRepository;

    const escrowService = {
      confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const prisma = {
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
        }),
      ),
    } as unknown as PrismaService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'INBOX_RETRY_BATCH_SIZE') return '10';
        if (key === 'INBOX_RETRY_LEASE_SECONDS') return '60';
        if (key === 'INBOX_RETRY_CONCURRENCY') return '2';
        if (key === 'INBOX_RETRY_BASE_SECONDS') return '1';
        if (key === 'INBOX_RETRY_MAX_SECONDS') return '30';
        return undefined;
      }),
    } as unknown as ConfigService;

    const service = new InboxService(inboxRepository, escrowService, configService, prisma);

    const result = await service.processFailedEvents('worker-1');

    expect(result.processedCount).toBe(1);
    expect(result.deadLetterCount).toBe(0);
    expect((escrowService.confirmPaymentInstructionFromWebhookWithinTransaction as jest.Mock).mock.calls.length).toBe(1);
    expect((inboxRepository.markProcessed as jest.Mock).mock.calls.length).toBe(1);
    expect((inboxRepository.markRetryFailure as jest.Mock).mock.calls.length).toBe(0);
  });

  it('deve mover para DEAD_LETTER quando exceder maxAttempts', async () => {
    const event = {
      id: '55f0fe81-41e3-46ec-9579-9a1fcf6c6f27',
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '4d13f8e3-4ac2-42f4-a6e2-0ac0f4f7b34f',
      provider: 'AKI',
      providerEventId: 'evt-2',
      eventType: 'payment.release.succeeded',
      signature: null,
      signatureValid: true,
      rawPayload: '{}',
      payload: {
        transactionId: '4d13f8e3-4ac2-42f4-a6e2-0ac0f4f7b34f',
        paymentInstructionId: '865e5fb0-1f9c-4820-b53c-0b6af95a36d5',
        instructionType: PaymentInstructionType.RELEASE,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerCode: 'AKI',
        amountMinor: '1000',
        currency: 'AOA',
      },
      status: InboxEventStatus.PROCESSING,
      attempts: 2,
      maxAttempts: 3,
      nextAttemptAt: null,
      lockedAt: new Date(),
      lockedBy: 'worker-1',
      lastError: 'erro anterior',
      processedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const inboxRepository = {
      claimRetryBatch: jest.fn(async () => [event]),
      markProcessed: jest.fn(async () => false),
      markRetryFailure: jest.fn(async () => ({ updated: true, deadLettered: true })),
      countBacklog: jest.fn(async () => 1),
      listDeadLetter: jest.fn(),
      retryDeadLetter: jest.fn(),
    } as unknown as InboxRepository;

    const escrowService = {
      confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(async () => {
        throw new Error('falha persistente');
      }),
    } as unknown as EscrowService;

    const prisma = {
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
        }),
      ),
    } as unknown as PrismaService;

    const configService = {
      get: jest.fn(() => undefined),
    } as unknown as ConfigService;

    const service = new InboxService(inboxRepository, escrowService, configService, prisma);

    const result = await service.processFailedEvents('worker-1');

    expect(result.processedCount).toBe(1);
    expect(result.deadLetterCount).toBe(1);
    expect((inboxRepository.markRetryFailure as jest.Mock).mock.calls.length).toBe(1);
  });
});
