import { Injectable, Logger } from '@nestjs/common';
import { PaymentInstruction, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PaymentInstructionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByProviderIdempotency(
    partnerId: string,
    providerCode: string,
    idempotencyKey: string,
  ): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        providerCode,
        idempotencyKey,
      },
    });
  }

  findProcessingReleaseByTransaction(partnerId: string, transactionId: string): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        transactionId,
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.PROCESSING,
      },
    });
  }

  create(data: Prisma.PaymentInstructionUncheckedCreateInput): Promise<PaymentInstruction> {
    return this.prisma.paymentInstruction.create({ data });
  }

  createInTransaction(
    tx: Prisma.TransactionClient,
    data: Prisma.PaymentInstructionUncheckedCreateInput,
  ): Promise<PaymentInstruction> {
    return tx.paymentInstruction.create({ data });
  }

  update(
    id: string,
    data: Prisma.PaymentInstructionUncheckedUpdateInput,
  ): Promise<PaymentInstruction> {
    return this.prisma.paymentInstruction.update({
      where: { id },
      data,
    });
  }

  updateInTransaction(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.PaymentInstructionUncheckedUpdateInput,
  ): Promise<PaymentInstruction> {
    return tx.paymentInstruction.update({
      where: { id },
      data,
    });
  }

  /**
   * Reclaims payment instructions whose lease expired (stale locks),
   * then claims a batch using FOR UPDATE SKIP LOCKED.
   */
  async claimReconciliationBatch(input: {
    workerId: string;
    limit: number;
    leaseSeconds: number;
    statuses: PaymentInstructionStatus[];
    olderThanCreatedAt?: Date;
    olderThanUpdatedAt?: Date;
    failureCodes?: string[];
  }): Promise<PaymentInstruction[]> {
    const staleCutoff = new Date(Date.now() - input.leaseSeconds * 1000);

    // Reclaim stale leases
    await this.prisma.$executeRaw`
      UPDATE payment_instructions
      SET
        locked_at = NULL,
        locked_by = NULL
      WHERE
        locked_at IS NOT NULL
        AND locked_at <= ${staleCutoff}
    `;

    return this.prisma.$transaction(async (tx) => {
      let query = Prisma.sql`
        WITH candidate_ids AS (
          SELECT pi.id
          FROM payment_instructions pi
          WHERE pi.status = ANY(${input.statuses}::"PaymentInstructionStatus"[])
            AND (pi.locked_at IS NULL OR pi.locked_at <= ${staleCutoff})
      `;

      if (input.olderThanCreatedAt) {
        query = Prisma.sql`${query}
            AND pi.created_at <= ${input.olderThanCreatedAt}`;
      }

      if (input.olderThanUpdatedAt) {
        query = Prisma.sql`${query}
            AND pi.updated_at <= ${input.olderThanUpdatedAt}`;
      }

      if (input.failureCodes && input.failureCodes.length > 0) {
        query = Prisma.sql`${query}
            AND pi.failure_code = ANY(${input.failureCodes})`;
      }

      query = Prisma.sql`${query}
          ORDER BY pi.updated_at ASC, pi.created_at ASC
          LIMIT ${input.limit}
          FOR UPDATE SKIP LOCKED
        ),
        claimed AS (
          UPDATE payment_instructions pi
          SET
            locked_at = NOW(),
            locked_by = ${input.workerId}
          FROM candidate_ids c
          WHERE pi.id = c.id
          RETURNING pi.id
        )
        SELECT id FROM claimed
      `;

      const rows = await tx.$queryRaw<Array<{ id: string }>>`${query}`;
      const ids = rows.map((row) => row.id);

      if (ids.length === 0) {
        return [];
      }

      return tx.paymentInstruction.findMany({
        where: { id: { in: ids } },
        include: {
          partner: {
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
            },
          },
        },
        orderBy: [{ updatedAt: 'asc' }, { createdAt: 'asc' }],
      });
    }, { timeout: 15_000, maxWait: 5_000 });
  }

  /**
   * Releases the distributed lock on a payment instruction.
   */
  async releaseLock(instructionId: string, workerId: string): Promise<boolean> {
    const result = await this.prisma.paymentInstruction.updateMany({
      where: { id: instructionId, lockedBy: workerId },
      data: { lockedAt: null, lockedBy: null },
    });
    return result.count === 1;
  }
}
