import { Injectable } from '@nestjs/common';
import { InboxEvent, InboxEventStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class InboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPending(data: Prisma.InboxEventUncheckedCreateInput): Promise<InboxEvent | null> {
    try {
      return await this.prisma.inboxEvent.create({ data });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        return null;
      }
      throw error;
    }
  }

  findByPartnerProviderEvent(input: {
    partnerId: string;
    provider: string;
    providerEventId: string;
  }): Promise<InboxEvent | null> {
    return this.prisma.inboxEvent.findUnique({
      where: {
        partner_provider_event_unique: {
          partnerId: input.partnerId,
          provider: input.provider,
          providerEventId: input.providerEventId,
        },
      },
    });
  }

  markFailed(id: string, errorMessage: string): Promise<InboxEvent> {
    return this.prisma.inboxEvent.update({
      where: { id },
      data: {
        status: InboxEventStatus.FAILED,
        attempts: { increment: 1 },
        lastError: errorMessage,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
    });
  }

  async claimRetryBatch(input: {
    workerId: string;
    limit: number;
    leaseSeconds: number;
  }): Promise<InboxEvent[]> {
    const staleLeaseCutoff = new Date(Date.now() - input.leaseSeconds * 1000);

    await this.prisma.$executeRaw`
      UPDATE inbox_events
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
          FROM inbox_events e
          WHERE
            e.status = 'FAILED'
            AND (e.next_attempt_at IS NULL OR e.next_attempt_at <= NOW())
            AND e.attempts < e.max_attempts
          ORDER BY e.updated_at ASC, e.created_at ASC, e.id ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${input.limit}
        ),
        claimed AS (
          UPDATE inbox_events e
          SET
            status = 'PROCESSING',
            locked_at = NOW(),
            locked_by = ${input.workerId}
          FROM candidate_ids c
          WHERE
            e.id = c.id
            AND e.status = 'FAILED'
          RETURNING e.id
        )
        SELECT id
        FROM claimed
      `;

      const ids = rows.map((row) => row.id);
      if (ids.length === 0) {
        return [];
      }

      return tx.inboxEvent.findMany({
        where: {
          id: { in: ids },
          status: InboxEventStatus.PROCESSING,
          lockedBy: input.workerId,
        },
        orderBy: [{ updatedAt: 'asc' }, { createdAt: 'asc' }],
      });
    }, { timeout: 15_000, maxWait: 5_000 });
  }

  async markProcessed(input: { id: string; workerId: string }): Promise<boolean> {
    const updated = await this.prisma.inboxEvent.updateMany({
      where: {
        id: input.id,
        status: InboxEventStatus.PROCESSING,
        lockedBy: input.workerId,
      },
      data: {
        status: InboxEventStatus.PROCESSED,
        attempts: { increment: 1 },
        processedAt: new Date(),
        lastError: null,
        nextAttemptAt: null,
        lockedAt: null,
        lockedBy: null,
      },
    });

    return updated.count === 1;
  }

  async markRetryFailure(input: {
    id: string;
    workerId: string;
    errorMessage: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: Date;
  }): Promise<{ updated: boolean; deadLettered: boolean }> {
    const attemptsAfterFailure = input.attempts + 1;
    const shouldDeadLetter = attemptsAfterFailure >= input.maxAttempts;

    const updated = await this.prisma.inboxEvent.updateMany({
      where: {
        id: input.id,
        status: InboxEventStatus.PROCESSING,
        lockedBy: input.workerId,
      },
      data: {
        status: shouldDeadLetter ? InboxEventStatus.DEAD_LETTER : InboxEventStatus.FAILED,
        attempts: { increment: 1 },
        lastError: input.errorMessage.slice(0, 512),
        nextAttemptAt: shouldDeadLetter ? null : input.nextAttemptAt,
        lockedAt: null,
        lockedBy: null,
      },
    });

    return {
      updated: updated.count === 1,
      deadLettered: shouldDeadLetter && updated.count === 1,
    };
  }

  listDeadLetter(input: { take: number; partnerId?: string }): Promise<InboxEvent[]> {
    return this.prisma.inboxEvent.findMany({
      where: {
        status: InboxEventStatus.DEAD_LETTER,
        partnerId: input.partnerId,
      },
      orderBy: [{ updatedAt: 'desc' }],
      take: input.take,
    });
  }

  async retryDeadLetter(input: { eventId: string }): Promise<boolean> {
    const updated = await this.prisma.inboxEvent.updateMany({
      where: {
        id: input.eventId,
        status: InboxEventStatus.DEAD_LETTER,
      },
      data: {
        status: InboxEventStatus.FAILED,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
    });

    return updated.count === 1;
  }

  countBacklog(): Promise<number> {
    return this.prisma.inboxEvent.count({
      where: {
        status: {
          in: [InboxEventStatus.FAILED, InboxEventStatus.DEAD_LETTER],
        },
      },
    });
  }

  private isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
