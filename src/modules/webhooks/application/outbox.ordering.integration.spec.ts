import { ConfigService } from '@nestjs/config';
import { OutboxEventStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { OutboxRepository } from '../infrastructure/outbox.repository';
import { OutboxService } from './outbox.service';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';

type EventRow = {
  id: string;
  partnerId: string;
  transactionId: string | null;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  lastError: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  partner: {
    id: string;
    webhookUrl: string | null;
  };
};

describe('Outbox ordering integration', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('deve manter ordem por aggregateId e permitir paralelismo entre agregados', async () => {
    const base = Date.now();
    const rows: EventRow[] = [
      'A1',
      'A2',
      'A3',
      'B1',
      'B2',
      'B3',
    ].map((id, index) => ({
      id,
      partnerId: 'partner-1',
      transactionId: null,
      aggregateType: 'ESCROW_TRANSACTION',
      aggregateId: id.startsWith('A') ? 'A' : 'B',
      eventType: 'escrow.status.changed',
      payload: { eventId: id },
      status: OutboxEventStatus.PENDING,
      attempts: 0,
      maxAttempts: 10,
      nextAttemptAt: null,
      lockedAt: null,
      lockedBy: null,
      lastError: null,
      publishedAt: null,
      createdAt: new Date(base + index * 1000),
      updatedAt: new Date(base + index * 1000),
      partner: {
        id: 'partner-1',
        webhookUrl: 'https://partner.example/webhook',
        webhookSecret: 'secret_1',
      },
    }));

    const activeByAggregate = new Map<string, number>();
    let crossAggregateParallel = false;
    const completionOrderByAggregate = new Map<string, string[]>();
    const retryableStatuses: OutboxEventStatus[] = [OutboxEventStatus.PENDING, OutboxEventStatus.FAILED];
    const backlogStatuses: OutboxEventStatus[] = [
      OutboxEventStatus.PENDING,
      OutboxEventStatus.FAILED,
      OutboxEventStatus.DEAD_LETTER,
    ];

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    global.fetch = jest.fn(async (_url: URL | RequestInfo, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as HeadersInit;
      const eventId =
        headers instanceof Headers
          ? headers.get('x-outbox-event-id') ?? ''
          : Array.isArray(headers)
            ? String(headers.find(([key]) => key.toLowerCase() === 'x-outbox-event-id')?.[1] ?? '')
            : String((headers as Record<string, string>)['x-outbox-event-id'] ?? '');
      const aggregateId = eventId.startsWith('A') ? 'A' : 'B';

      const otherAggregate = aggregateId === 'A' ? 'B' : 'A';
      if ((activeByAggregate.get(otherAggregate) ?? 0) > 0) {
        crossAggregateParallel = true;
      }

      activeByAggregate.set(aggregateId, (activeByAggregate.get(aggregateId) ?? 0) + 1);
      await sleep(20);
      activeByAggregate.set(aggregateId, Math.max(0, (activeByAggregate.get(aggregateId) ?? 1) - 1));

      const sequence = completionOrderByAggregate.get(aggregateId) ?? [];
      sequence.push(eventId);
      completionOrderByAggregate.set(aggregateId, sequence);

      return {
        ok: true,
        status: 200,
      } as Response;
    }) as unknown as typeof fetch;

    const outboxRepository = {
      claimPendingBatch: jest.fn(async ({ workerId, limit, leaseSeconds }: { workerId: string; limit: number; leaseSeconds: number }) => {
        const staleCutoff = new Date(Date.now() - leaseSeconds * 1000);

        for (const row of rows) {
          const stale =
            row.status === OutboxEventStatus.PROCESSING &&
            row.lockedAt &&
            row.lockedAt <= staleCutoff &&
            row.attempts < row.maxAttempts;
          if (stale) {
            row.status = OutboxEventStatus.FAILED;
            row.lockedAt = null;
            row.lockedBy = null;
            row.nextAttemptAt = row.nextAttemptAt ?? new Date();
          }
        }

        const now = new Date();
        const candidates = rows
          .filter((row) => {
            if (!retryableStatuses.includes(row.status)) {
              return false;
            }
            if (row.attempts >= row.maxAttempts) {
              return false;
            }
            if (row.nextAttemptAt && row.nextAttemptAt > now) {
              return false;
            }

            const activeProcessing = rows.some((other) =>
              other.aggregateType === row.aggregateType &&
              other.aggregateId === row.aggregateId &&
              other.status === OutboxEventStatus.PROCESSING &&
              (!other.lockedAt || other.lockedAt > staleCutoff),
            );
            if (activeProcessing) {
              return false;
            }

            const olderEligible = rows.some((other) =>
              other.aggregateType === row.aggregateType &&
              other.aggregateId === row.aggregateId &&
              retryableStatuses.includes(other.status) &&
              other.attempts < other.maxAttempts &&
              (!other.nextAttemptAt || other.nextAttemptAt <= now) &&
              (other.createdAt < row.createdAt ||
                (other.createdAt.getTime() === row.createdAt.getTime() && other.id < row.id)),
            );

            return !olderEligible;
          })
          .sort((a, b) => {
            const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
            if (createdDiff !== 0) {
              return createdDiff;
            }
            return a.id.localeCompare(b.id);
          })
          .slice(0, limit);

        for (const candidate of candidates) {
          candidate.status = OutboxEventStatus.PROCESSING;
          candidate.lockedBy = workerId;
          candidate.lockedAt = new Date();
        }

        return candidates;
      }),
      markSent: jest.fn(async ({ eventId, workerId }: { eventId: string; workerId: string }) => {
        const row = rows.find((entry) => entry.id === eventId);
        if (!row || row.status !== OutboxEventStatus.PROCESSING || row.lockedBy !== workerId) {
          return false;
        }

        row.status = OutboxEventStatus.SENT;
        row.publishedAt = new Date();
        row.lockedAt = null;
        row.lockedBy = null;
        row.nextAttemptAt = null;
        row.lastError = null;
        return true;
      }),
      markFailure: jest.fn(async ({ eventId, workerId, attempts, maxAttempts, errorMessage, nextAttemptAt }: {
        eventId: string;
        workerId: string;
        attempts: number;
        maxAttempts: number;
        errorMessage: string;
        nextAttemptAt: Date;
      }) => {
        const row = rows.find((entry) => entry.id === eventId);
        if (!row || row.status !== OutboxEventStatus.PROCESSING || row.lockedBy !== workerId) {
          return {
            updated: false,
            deadLettered: false,
          };
        }

        const deadLettered = attempts + 1 >= maxAttempts;
        row.status = deadLettered ? OutboxEventStatus.DEAD_LETTER : OutboxEventStatus.FAILED;
        row.attempts += 1;
        row.lastError = errorMessage;
        row.nextAttemptAt = deadLettered ? null : nextAttemptAt;
        row.lockedAt = null;
        row.lockedBy = null;

        return {
          updated: true,
          deadLettered,
        };
      }),
      countBacklog: jest.fn(async () =>
        rows.filter((row) => backlogStatuses.includes(row.status)).length,
      ),
      listDeadLetter: jest.fn(),
      retryDeadLetter: jest.fn(),
    } as unknown as OutboxRepository;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_WORKER_BATCH_SIZE') return '10';
        if (key === 'OUTBOX_LEASE_SECONDS') return '60';
        if (key === 'OUTBOX_WORKER_CONCURRENCY') return '2';
        if (key === 'OUTBOX_RETRY_BASE_SECONDS') return '1';
        if (key === 'OUTBOX_RETRY_MAX_SECONDS') return '10';
        return undefined;
      }),
    } as unknown as ConfigService;

    const prisma = {} as PrismaService;
    const paymentOrchestrator = {} as PaymentOrchestratorService;
    const partnerWebhookSecretCryptoService = {
      encrypt: jest.fn(),
      decrypt: jest.fn(async () => 'secret_1'),
    } as unknown as PartnerWebhookSecretCryptoService;

    const service = new OutboxService(
      outboxRepository,
      prisma,
      configService,
      paymentOrchestrator,
      partnerWebhookSecretCryptoService,
    );

    let guard = 0;
    while (rows.some((row) => row.status !== OutboxEventStatus.SENT) && guard < 20) {
      await Promise.all([
        service.processPendingEvents('worker-a'),
        service.processPendingEvents('worker-b'),
      ]);
      guard += 1;
    }

    expect(rows.every((row) => row.status === OutboxEventStatus.SENT)).toBe(true);
    expect(completionOrderByAggregate.get('A')).toEqual(['A1', 'A2', 'A3']);
    expect(completionOrderByAggregate.get('B')).toEqual(['B1', 'B2', 'B3']);
    expect(crossAggregateParallel).toBe(true);
  });
});
