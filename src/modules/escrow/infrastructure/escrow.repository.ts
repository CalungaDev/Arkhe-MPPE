import { Injectable } from '@nestjs/common';
import { EscrowStatus, EscrowTransaction, LedgerEntry, PartnerStatus, PaymentInstruction, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export type EscrowTransactionWithPartner = EscrowTransaction & {
  partner: {
    id: string;
    code: string;
    name: string;
    status: PartnerStatus;
    apiKeyScopes: string[];
  };
};

@Injectable()
export class EscrowRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIdempotencyKey(partnerId: string, idempotencyKey: string): Promise<EscrowTransaction | null> {
    return this.prisma.escrowTransaction.findUnique({
      where: {
        partner_idempotency_unique: {
          partnerId,
          idempotencyKey,
        },
      },
    });
  }

  findByIdForPartner(partnerId: string, id: string): Promise<EscrowTransaction | null> {
    return this.prisma.escrowTransaction.findFirst({
      where: { partnerId, id },
    });
  }

  listPaymentInstructionsForPartner(partnerId: string, transactionId: string): Promise<PaymentInstruction[]> {
    return this.prisma.paymentInstruction.findMany({
      where: {
        partnerId,
        transactionId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  findPaymentInstructionForPartner(partnerId: string, transactionId: string, instructionId: string): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        transactionId,
        id: instructionId,
      },
    });
  }

  listLedgerEntriesForPartner(partnerId: string, transactionId: string): Promise<LedgerEntry[]> {
    return this.prisma.ledgerEntry.findMany({
      where: {
        partnerId,
        transactionId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  create(data: Prisma.EscrowTransactionCreateInput): Promise<EscrowTransaction> {
    return this.prisma.escrowTransaction.create({ data });
  }

  async reclaimStaleLeases(leaseSeconds: number): Promise<number> {
    const staleCutoff = new Date(Date.now() - leaseSeconds * 1000);
    const result = await this.prisma.$executeRaw`
      UPDATE escrow_transactions
      SET locked_at = NULL, locked_by = NULL
      WHERE locked_at IS NOT NULL
        AND locked_at <= ${staleCutoff}
    `;
    return result;
  }

  async claimBatchForProcessing(input: {
    workerId: string;
    limit: number;
    leaseSeconds: number;
    statuses: EscrowStatus[];
  }): Promise<EscrowTransactionWithPartner[]> {
    const staleCutoff = new Date(Date.now() - input.leaseSeconds * 1000);
    const { workerId, limit, statuses } = input;

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        WITH candidate_ids AS (
          SELECT e.id
          FROM escrow_transactions e
          JOIN partners p ON p.id = e.partner_id
          WHERE e.status = ANY(${statuses}::"EscrowStatus"[])
            AND p.status = 'ACTIVE'
            AND (e.locked_at IS NULL OR e.locked_at <= ${staleCutoff})
          ORDER BY e.updated_at ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        ),
        claimed AS (
          UPDATE escrow_transactions e
          SET locked_at = NOW(), locked_by = ${workerId}
          FROM candidate_ids c
          WHERE e.id = c.id
            AND (e.locked_at IS NULL OR e.locked_at <= ${staleCutoff})
          RETURNING e.id
        )
        SELECT id FROM claimed
      `;

      const ids = rows.map((row) => row.id);
      if (ids.length === 0) {
        return [];
      }

      return tx.escrowTransaction.findMany({
        where: { id: { in: ids } },
        include: {
          partner: {
            select: { id: true, code: true, name: true, status: true, apiKeyScopes: true },
          },
        },
        orderBy: [{ updatedAt: 'asc' }],
      }) as unknown as EscrowTransactionWithPartner[];
    }, { timeout: 15_000, maxWait: 5_000 });
  }

  async releaseLock(escrowId: string, workerId: string): Promise<boolean> {
    const result = await this.prisma.escrowTransaction.updateMany({
      where: { id: escrowId, lockedBy: workerId },
      data: { lockedAt: null, lockedBy: null },
    });
    return result.count === 1;
  }

  async tryClaimOne(
    escrowId: string,
    workerId: string,
    leaseSeconds: number,
  ): Promise<EscrowTransactionWithPartner | null> {
    const staleCutoff = new Date(Date.now() - leaseSeconds * 1000);

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE escrow_transactions
        SET locked_at = NOW(), locked_by = ${workerId}
        WHERE id = ${escrowId}::uuid
          AND (locked_at IS NULL OR locked_at <= ${staleCutoff})
        RETURNING id
      `;

      if (rows.length === 0) {
        return null;
      }

      return tx.escrowTransaction.findUnique({
        where: { id: rows[0].id },
        include: {
          partner: {
            select: { id: true, code: true, name: true, status: true, apiKeyScopes: true },
          },
        },
      }) as unknown as EscrowTransactionWithPartner | null;
    }, { timeout: 10_000, maxWait: 3_000 });
  }

  /**
   * Releases ALL leases held by a given worker.
   * Used during graceful shutdown to clean up orphaned locks.
   */
  async releaseWorkerLeases(workerId: string): Promise<number> {
    const result = await this.prisma.escrowTransaction.updateMany({
      where: { lockedBy: workerId },
      data: { lockedAt: null, lockedBy: null },
    });
    return result.count;
  }
}
