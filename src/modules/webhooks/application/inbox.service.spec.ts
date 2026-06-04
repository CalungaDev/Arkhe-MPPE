jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  InboxEventStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    PROCESSED: 'PROCESSED',
    FAILED: 'FAILED',
    DEAD_LETTER: 'DEAD_LETTER',
  },
  PartnerStatus: {
    ACTIVE: 'ACTIVE',
    SUSPENDED: 'SUSPENDED',
    DISABLED: 'DISABLED',
    INACTIVE: 'INACTIVE',
  },
  PaymentInstructionStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SUCCEEDED: 'SUCCEEDED',
    FAILED: 'FAILED',
    UNKNOWN: 'UNKNOWN',
  },
  PaymentInstructionType: {
    DEPOSIT: 'DEPOSIT',
    RELEASE: 'RELEASE',
    REFUND: 'REFUND',
  },
  EscrowStatus: {
    PENDING_DEPOSIT: 'PENDING_DEPOSIT',
    FUNDS_SECURED: 'FUNDS_SECURED',
    DEPOSIT_FAILED: 'DEPOSIT_FAILED',
    DEPOSIT_EXPIRED: 'DEPOSIT_EXPIRED',
    DISPATCHED: 'DISPATCHED',
    DELIVERED: 'DELIVERED',
    RELEASE_PENDING: 'RELEASE_PENDING',
    RELEASE_FAILED: 'RELEASE_FAILED',
    COMPLETED: 'COMPLETED',
    DISPUTE: 'DISPUTE',
    REFUND_PENDING: 'REFUND_PENDING',
    REFUND_FAILED: 'REFUND_FAILED',
    REFUNDED: 'REFUNDED',
    CANCELLED: 'CANCELLED',
    MANUAL_REVIEW: 'MANUAL_REVIEW',
  },
  Prisma: {
    TransactionIsolationLevel: {
      Serializable: 'Serializable',
    },
  },
}));

import { ConfigService } from '@nestjs/config';
import { InboxEventStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { EscrowService } from '../../escrow/application/escrow.service';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { InboxService } from './inbox.service';

describe('InboxService', () => {
  it('deve reprocessar evento FAILED e marcar como PROCESSED', async () => {
    const event = {
      id: '1e915f31-92e5-44fc-a95f-6ddf291ad0ab',
      partnerId: 'partner-1',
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
              id: 'partner-1',
              code: 'partner-1',
              name: 'Partner 1',
              status: PartnerStatus.ACTIVE,
            })),
          },
        }),
      ),
    } as unknown as PrismaService;

    const configService = { get: jest.fn(() => undefined) } as unknown as ConfigService;
    const service = new InboxService(inboxRepository, escrowService, configService, prisma);

    const result = await service.processFailedEvents('worker-1');

    expect(result.processedCount).toBe(1);
    expect(result.deadLetterCount).toBe(0);
    expect(escrowService.confirmPaymentInstructionFromWebhookWithinTransaction).toHaveBeenCalledTimes(1);
    expect(inboxRepository.markProcessed).toHaveBeenCalledTimes(1);
  });

  it('deve mover para DEAD_LETTER quando exceder maxAttempts', async () => {
    const event = {
      id: '55f0fe81-41e3-46ec-9579-9a1fcf6c6f27',
      partnerId: 'partner-1',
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
              id: 'partner-1',
              code: 'partner-1',
              name: 'Partner 1',
              status: PartnerStatus.ACTIVE,
            })),
          },
        }),
      ),
    } as unknown as PrismaService;

    const configService = { get: jest.fn(() => undefined) } as unknown as ConfigService;
    const service = new InboxService(inboxRepository, escrowService, configService, prisma);

    const result = await service.processFailedEvents('worker-1');

    expect(result.processedCount).toBe(1);
    expect(result.deadLetterCount).toBe(1);
    expect(inboxRepository.markRetryFailure).toHaveBeenCalledTimes(1);
  });
});
