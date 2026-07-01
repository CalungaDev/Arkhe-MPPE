import { Injectable } from '@nestjs/common';
import { LedgerEntry, Prisma, PrismaPromise } from '@prisma/client';

@Injectable()
export class LedgerRepository {
  findLatestByTransaction(
    tx: Prisma.TransactionClient,
    transactionId: string,
  ): Promise<Pick<LedgerEntry, 'ledgerHash'> | null> {
    return tx.ledgerEntry.findFirst({
      where: { transactionId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { ledgerHash: true },
    });
  }

  createMany(
    tx: Prisma.TransactionClient,
    data: Prisma.LedgerEntryCreateManyInput[],
  ): PrismaPromise<Prisma.BatchPayload> {
    return tx.ledgerEntry.createMany({ data });
  }
}
