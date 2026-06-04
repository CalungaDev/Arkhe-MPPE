import { Injectable } from '@nestjs/common';
import { Prisma, PrismaPromise } from '@prisma/client';

@Injectable()
export class LedgerRepository {
  createMany(
    tx: Prisma.TransactionClient,
    data: Prisma.LedgerEntryCreateManyInput[],
  ): PrismaPromise<Prisma.BatchPayload> {
    return tx.ledgerEntry.createMany({ data });
  }
}
