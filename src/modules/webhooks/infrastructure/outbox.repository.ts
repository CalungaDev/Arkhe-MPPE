import { Injectable } from '@nestjs/common';
import { OutboxEvent, OutboxEventStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export type OutboxEventWithPartner = OutboxEvent & {
  partner: {
    id: string;
    webhookUrl: string | null;
    webhookSecret: string | null;
  };
};

@Injectable()
export class OutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async claimPendingBatch(input: {
    workerId: string;
    limit: number;
    leaseSeconds: number;
  }): Promise<OutboxEventWithPartner[]> {
    const staleLeaseCutoff = new Date(Date.now() - input.leaseSeconds * 1000);

    await this.prisma.$executeRaw`
      UPDATE outbox_events
      SET
        status = 'FAILED',
        locked_at = NULL,
        locked_by = NULL,
        next_attempt_at = COALESCE(next_attempt_at, NOW()),
        last_error = LEFT(
          COALESCE(last_error, 'Lease expirado. Evento devolvido para retry.'),
          512
        )
      WHERE
        status = 'PROCESSING'
        AND locked_at IS NOT NULL
        AND locked_at <= ${staleLeaseCutoff}
        AND attempts < max_attempts
    `;

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        WITH candidate_ids AS (
          SELECT e.id
          FROM outbox_events e
          WHERE
            e.status IN ('PENDING', 'FAILED')
            AND (e.next_attempt_at IS NULL OR e.next_attempt_at <= NOW())
            AND e.attempts < e.max_attempts
            AND NOT EXISTS (
              SELECT 1
              FROM outbox_events p
              WHERE
                p.aggregate_type = e.aggregate_type
                AND p.aggregate_id = e.aggregate_id
                AND p.status = 'PROCESSING'
                AND (p.locked_at IS NULL OR p.locked_at > ${staleLeaseCutoff})
            )
            AND NOT EXISTS (
              SELECT 1
              FROM outbox_events older
              WHERE
                older.aggregate_type = e.aggregate_type
                AND older.aggregate_id = e.aggregate_id
                AND older.status IN ('PENDING', 'FAILED')
                AND (older.next_attempt_at IS NULL OR older.next_attempt_at <= NOW())
                AND older.attempts < older.max_attempts
                AND (
                  older.created_at < e.created_at
                  OR (older.created_at = e.created_at AND older.id < e.id)
                )
            )
          ORDER BY e.created_at ASC, e.id ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${input.limit}
        ),
        claimed AS (
          UPDATE outbox_events e
          SET
            status = 'PROCESSING',
            locked_at = NOW(),
            locked_by = ${input.workerId}
          FROM candidate_ids c
          WHERE
            e.id = c.id
            AND e.status IN ('PENDING', 'FAILED')
          RETURNING e.id
        )
        SELECT id
        FROM claimed
      `;

      const ids = rows.map((row) => row.id);
      if (ids.length === 0) {
        return [];
      }

      return tx.outboxEvent.findMany({
        where: {
          id: { in: ids },
        },
        include: {
          partner: {
            select: {
              id: true,
              webhookUrl: true,
              webhookSecret: true,
            },
          },
        },
      });
    }, { timeout: 15_000, maxWait: 5_000 });
  }

  async markSent(input: { eventId: string; workerId: string }): Promise<boolean> {
    const updateResult = await this.prisma.outboxEvent.updateMany({
      where: {
        id: input.eventId,
        status: OutboxEventStatus.PROCESSING,
        lockedBy: input.workerId,
      },
      data: {
        status: OutboxEventStatus.SENT,
        publishedAt: new Date(),
        lastError: null,
        nextAttemptAt: null,
        lockedAt: null,
        lockedBy: null,
      },
    });

    return updateResult.count === 1;
  }

  async markFailure(input: {
    eventId: string;
    workerId: string;
    errorMessage: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: Date;
  }): Promise<{ updated: boolean; deadLettered: boolean }> {
    const attemptsAfterFailure = input.attempts + 1;
    const shouldDeadLetter = attemptsAfterFailure >= input.maxAttempts;

    const updateResult = await this.prisma.outboxEvent.updateMany({
      where: {
        id: input.eventId,
        status: OutboxEventStatus.PROCESSING,
        lockedBy: input.workerId,
      },
      data: {
        status: shouldDeadLetter ? OutboxEventStatus.DEAD_LETTER : OutboxEventStatus.FAILED,
        attempts: { increment: 1 },
        lastError: input.errorMessage,
        nextAttemptAt: shouldDeadLetter ? null : input.nextAttemptAt,
        lockedAt: null,
        lockedBy: null,
      },
    });

    return {
      updated: updateResult.count === 1,
      deadLettered: shouldDeadLetter && updateResult.count === 1,
    };
  }

  create(data: Prisma.OutboxEventUncheckedCreateInput): Promise<OutboxEvent> {
    return this.prisma.outboxEvent.create({ data });
  }

  listDeadLetter(input: { take: number; partnerId?: string }): Promise<OutboxEventWithPartner[]> {
    return this.prisma.outboxEvent.findMany({
      where: {
        status: OutboxEventStatus.DEAD_LETTER,
        partnerId: input.partnerId,
      },
      include: {
        partner: {
          select: {
            id: true,
            webhookUrl: true,
            webhookSecret: true,
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }],
      take: input.take,
    });
  }

  async retryDeadLetter(input: { eventId: string }): Promise<boolean> {
    const updated = await this.prisma.outboxEvent.updateMany({
      where: {
        id: input.eventId,
        status: OutboxEventStatus.DEAD_LETTER,
      },
      data: {
        status: OutboxEventStatus.FAILED,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lockedBy: null,
        publishedAt: null,
      },
    });

    return updated.count === 1;
  }

  countBacklog(): Promise<number> {
    return this.prisma.outboxEvent.count({
      where: {
        status: {
          in: [OutboxEventStatus.PENDING, OutboxEventStatus.FAILED, OutboxEventStatus.DEAD_LETTER],
        },
      },
    });
  }
}
