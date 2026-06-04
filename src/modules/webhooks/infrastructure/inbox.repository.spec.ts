jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  InboxEventStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    PROCESSED: 'PROCESSED',
    FAILED: 'FAILED',
    DEAD_LETTER: 'DEAD_LETTER',
  },
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {},
  },
}));

import { InboxEventStatus } from '@prisma/client';
import { InboxRepository } from './inbox.repository';

type Row = {
  id: string;
  partnerId: string;
  provider: string;
  providerEventId: string;
  eventType: string;
  status: InboxEventStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

describe('InboxRepository claim rules', () => {
  function row(input: Partial<Row> & { id: string; providerEventId: string; createdAt: Date }): Row {
    return {
      id: input.id,
      partnerId: input.partnerId ?? 'partner-1',
      provider: input.provider ?? 'AKI',
      providerEventId: input.providerEventId,
      eventType: input.eventType ?? 'payment.release.succeeded',
      status: input.status ?? InboxEventStatus.FAILED,
      attempts: input.attempts ?? 0,
      maxAttempts: input.maxAttempts ?? 10,
      nextAttemptAt: input.nextAttemptAt ?? null,
      lockedAt: input.lockedAt ?? null,
      lockedBy: input.lockedBy ?? null,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt ?? input.createdAt,
    };
  }

  function buildRepository(initialRows: Row[]) {
    const rows = initialRows;

    const applyStaleLeaseRecovery = async (_query: TemplateStringsArray, staleLeaseCutoff: Date) => {
      for (const row of rows) {
        const stale =
          row.status === InboxEventStatus.PROCESSING &&
          row.lockedAt &&
          row.lockedAt <= staleLeaseCutoff &&
          row.attempts < row.maxAttempts;

        if (stale) {
          row.status = InboxEventStatus.FAILED;
          row.lockedAt = null;
          row.lockedBy = null;
          row.nextAttemptAt = row.nextAttemptAt ?? new Date(staleLeaseCutoff.getTime());
          row.updatedAt = new Date();
        }
      }

      return 1;
    };

    const tx = {
      $executeRaw: jest.fn(applyStaleLeaseRecovery),
      $queryRaw: jest.fn(async (_query: TemplateStringsArray, limit: number, workerId: string) => {
        const now = new Date();
        return rows
          .filter((row) => {
            if (row.status !== InboxEventStatus.FAILED) {
              return false;
            }
            if (row.attempts >= row.maxAttempts) {
              return false;
            }
            if (row.nextAttemptAt && row.nextAttemptAt > now) {
              return false;
            }
            return true;
          })
          .sort((a, b) => {
            const diff = a.updatedAt.getTime() - b.updatedAt.getTime();
            return diff !== 0 ? diff : a.id.localeCompare(b.id);
          })
          .slice(0, limit)
          .map((row) => {
            row.status = InboxEventStatus.PROCESSING;
            row.lockedAt = new Date();
            row.lockedBy = workerId;
            row.updatedAt = new Date();
            return { id: row.id };
          });
      }),
      inboxEvent: {
        updateMany: jest.fn(async ({ where, data }: { where: { id: { in: string[] }; status: InboxEventStatus }; data: { status: InboxEventStatus; lockedAt: Date; lockedBy: string } }) => {
          let count = 0;
          for (const row of rows) {
            if (!where.id.in.includes(row.id) || row.status !== where.status) {
              continue;
            }

            row.status = data.status;
            row.lockedAt = data.lockedAt;
            row.lockedBy = data.lockedBy;
            row.updatedAt = new Date();
            count += 1;
          }

          return { count };
        }),
        findMany: jest.fn(async ({ where }: { where: { id: { in: string[] }; status: InboxEventStatus; lockedBy: string } }) =>
          rows
            .filter((row) => where.id.in.includes(row.id) && row.status === where.status && row.lockedBy === where.lockedBy)
            .map((row) => ({ ...row })),
        ),
      },
    };

    const prisma = {
      $executeRaw: jest.fn(applyStaleLeaseRecovery),
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(tx)),
    };

    return new InboxRepository(prisma as never);
  }

  it('deve claimar eventos na ordem de updatedAt', async () => {
    const base = new Date('2026-04-26T10:00:00.000Z');
    const repository = buildRepository([
      row({ id: 'A1', providerEventId: 'evt-1', createdAt: new Date(base.getTime() + 1000), updatedAt: new Date(base.getTime() + 1000) }),
      row({ id: 'A2', providerEventId: 'evt-2', createdAt: new Date(base.getTime()), updatedAt: new Date(base.getTime()) }),
    ]);

    const claimed = await repository.claimRetryBatch({
      workerId: 'worker-1',
      limit: 10,
      leaseSeconds: 60,
    });

    expect(claimed.map((event) => event.id)).toEqual(['A1', 'A2']);
  });

  it('deve mover lease expirado de PROCESSING para retry', async () => {
    const now = new Date();
    const repository = buildRepository([
      row({
        id: 'A0',
        providerEventId: 'evt-1',
        createdAt: new Date(now.getTime() - 2000),
        status: InboxEventStatus.PROCESSING,
        lockedAt: new Date(now.getTime() - 120000),
        lockedBy: 'worker-x',
      }),
    ]);

    const claimed = await repository.claimRetryBatch({
      workerId: 'worker-1',
      limit: 10,
      leaseSeconds: 60,
    });

    expect(claimed).toHaveLength(1);
    expect(claimed[0].status).toBe(InboxEventStatus.PROCESSING);
    expect(claimed[0].lockedBy).toBe('worker-1');
  });
});
