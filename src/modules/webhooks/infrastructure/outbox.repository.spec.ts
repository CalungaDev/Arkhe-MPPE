import { OutboxEventStatus } from '@prisma/client';
import { OutboxRepository } from './outbox.repository';

type Row = {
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
};

describe('OutboxRepository claim rules', () => {
  function buildRepository(initialRows: Row[]) {
    const rows = initialRows;
    const retryableStatuses: OutboxEventStatus[] = [OutboxEventStatus.PENDING, OutboxEventStatus.FAILED];

    const applyStaleLeaseRecovery = async (_query: TemplateStringsArray, staleLeaseCutoff: Date) => {
      for (const row of rows) {
        const stale =
          row.status === OutboxEventStatus.PROCESSING &&
          row.lockedAt &&
          row.lockedAt <= staleLeaseCutoff &&
          row.attempts < row.maxAttempts;

        if (stale) {
          row.status = OutboxEventStatus.FAILED;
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
      $queryRaw: jest.fn(async (_query: TemplateStringsArray, staleLeaseCutoff: Date, limit: number, workerId: string) => {
        const now = new Date();
        const eligible = rows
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

            const hasActiveProcessing = rows.some((other) =>
              other.aggregateType === row.aggregateType &&
              other.aggregateId === row.aggregateId &&
              other.status === OutboxEventStatus.PROCESSING &&
              (!other.lockedAt || other.lockedAt > staleLeaseCutoff),
            );
            if (hasActiveProcessing) {
              return false;
            }

            const hasOlderEligible = rows.some((other) =>
              other.aggregateType === row.aggregateType &&
              other.aggregateId === row.aggregateId &&
              retryableStatuses.includes(other.status) &&
              other.attempts < other.maxAttempts &&
              (!other.nextAttemptAt || other.nextAttemptAt <= now) &&
              (other.createdAt < row.createdAt ||
                (other.createdAt.getTime() === row.createdAt.getTime() && other.id < row.id)),
            );

            return !hasOlderEligible;
          })
          .sort((a, b) => {
            const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
            if (createdDiff !== 0) {
              return createdDiff;
            }
            return a.id.localeCompare(b.id);
          })
          .slice(0, limit)
          .map((row) => {
            row.status = OutboxEventStatus.PROCESSING;
            row.lockedAt = new Date();
            row.lockedBy = workerId;
            row.updatedAt = new Date();
            return { id: row.id };
          });

        return eligible;
      }),
      outboxEvent: {
        updateMany: jest.fn(async ({ where, data }: { where: { id: { in: string[] } }; data: { status: OutboxEventStatus; lockedAt: Date; lockedBy: string } }) => {
          let count = 0;
          for (const row of rows) {
            if (!where.id.in.includes(row.id)) {
              continue;
            }

            if (!retryableStatuses.includes(row.status)) {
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
        findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
          rows
            .filter((row) => where.id.in.includes(row.id))
            .map((row) => ({
              ...row,
              partner: {
                id: row.partnerId,
                webhookUrl: 'https://partner.test/hook',
              },
            })),
        ),
      },
    };

    const prisma = {
      $executeRaw: jest.fn(applyStaleLeaseRecovery),
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(tx)),
    };

    return {
      repository: new OutboxRepository(prisma as never),
      rows,
    };
  }

  function row(input: Partial<Row> & { id: string; aggregateId: string; createdAt: Date }): Row {
    return {
      id: input.id,
      partnerId: input.partnerId ?? 'partner-1',
      transactionId: null,
      aggregateType: 'ESCROW_TRANSACTION',
      aggregateId: input.aggregateId,
      eventType: 'escrow.status.changed',
      payload: {},
      status: input.status ?? OutboxEventStatus.PENDING,
      attempts: input.attempts ?? 0,
      maxAttempts: input.maxAttempts ?? 10,
      nextAttemptAt: input.nextAttemptAt ?? null,
      lockedAt: input.lockedAt ?? null,
      lockedBy: input.lockedBy ?? null,
      lastError: null,
      publishedAt: null,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt ?? input.createdAt,
    };
  }

  it('nao deve claimar evento posterior do mesmo agregado se existe anterior pendente', async () => {
    const base = new Date('2026-04-26T10:00:00.000Z');
    const { repository } = buildRepository([
      row({ id: 'A1', aggregateId: 'A', createdAt: new Date(base.getTime()) }),
      row({ id: 'A2', aggregateId: 'A', createdAt: new Date(base.getTime() + 1000) }),
    ]);

    const claimed = await repository.claimPendingBatch({
      workerId: 'worker-1',
      limit: 10,
      leaseSeconds: 60,
    });

    expect(claimed.map((event) => event.id)).toEqual(['A1']);
  });

  it('nao deve claimar evento se existe PROCESSING ativo no mesmo agregado', async () => {
    const now = new Date();
    const { repository } = buildRepository([
      row({
        id: 'A0',
        aggregateId: 'A',
        createdAt: new Date(now.getTime() - 2000),
        status: OutboxEventStatus.PROCESSING,
        lockedAt: new Date(now.getTime() - 5000),
        lockedBy: 'worker-x',
      }),
      row({
        id: 'A1',
        aggregateId: 'A',
        createdAt: new Date(now.getTime() - 1000),
        status: OutboxEventStatus.PENDING,
      }),
    ]);

    const claimed = await repository.claimPendingBatch({
      workerId: 'worker-1',
      limit: 10,
      leaseSeconds: 60,
    });

    expect(claimed).toHaveLength(0);
  });

  it('deve claimar evento quando PROCESSING anterior estiver com lease expirado', async () => {
    const now = new Date();
    const { repository } = buildRepository([
      row({
        id: 'A0',
        aggregateId: 'A',
        createdAt: new Date(now.getTime() - 2000),
        status: OutboxEventStatus.PROCESSING,
        lockedAt: new Date(now.getTime() - 120000),
        lockedBy: 'worker-x',
      }),
    ]);

    const claimed = await repository.claimPendingBatch({
      workerId: 'worker-1',
      limit: 10,
      leaseSeconds: 60,
    });

    expect(claimed.map((event) => event.id)).toEqual(['A0']);
    expect(claimed[0].status).toBe(OutboxEventStatus.PROCESSING);
    expect(claimed[0].lockedBy).toBe('worker-1');
  });
});
