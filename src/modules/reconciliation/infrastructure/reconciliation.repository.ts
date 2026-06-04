import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ReconciliationItem,
  ReconciliationMismatchType,
  ReconciliationRun,
  ReconciliationRunStatus,
  ReconciliationSeverity,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class ReconciliationRepository {
  constructor(private readonly prisma: PrismaService) {}

  createRun(data: Prisma.ReconciliationRunUncheckedCreateInput): Promise<ReconciliationRun> {
    return this.prisma.reconciliationRun.create({ data });
  }

  completeRun(input: {
    runId: string;
    totals: {
      totalArkheRecords: number;
      totalProviderRecords: number;
      totalMatchedRecords: number;
      totalMismatches: number;
    };
  }): Promise<ReconciliationRun> {
    return this.prisma.reconciliationRun.update({
      where: { id: input.runId },
      data: {
        status: ReconciliationRunStatus.COMPLETED,
        completedAt: new Date(),
        totalArkheRecords: input.totals.totalArkheRecords,
        totalProviderRecords: input.totals.totalProviderRecords,
        totalMatchedRecords: input.totals.totalMatchedRecords,
        totalMismatches: input.totals.totalMismatches,
      },
    });
  }

  failRun(input: { runId: string; reason: string }): Promise<ReconciliationRun> {
    return this.prisma.reconciliationRun.update({
      where: { id: input.runId },
      data: {
        status: ReconciliationRunStatus.FAILED,
        completedAt: new Date(),
        failedReason: input.reason.slice(0, 512),
      },
    });
  }

  createItem(data: Prisma.ReconciliationItemUncheckedCreateInput): Promise<ReconciliationItem> {
    return this.prisma.reconciliationItem.create({ data });
  }

  listRuns(input: {
    partnerId?: string;
    providerCode?: string;
    status?: ReconciliationRunStatus;
    take: number;
  }): Promise<ReconciliationRun[]> {
    return this.prisma.reconciliationRun.findMany({
      where: {
        partnerId: input.partnerId,
        providerCode: input.providerCode,
        status: input.status,
      },
      orderBy: [{ startedAt: 'desc' }],
      take: input.take,
    });
  }

  findRunById(runId: string): Promise<(ReconciliationRun & { items: ReconciliationItem[] }) | null> {
    return this.prisma.reconciliationRun.findUnique({
      where: { id: runId },
      include: {
        items: true,
      },
    });
  }

  listItems(input: {
    severity?: ReconciliationSeverity;
    mismatchType?: ReconciliationMismatchType;
    status?: 'OPEN' | 'RESOLVED';
    take: number;
  }): Promise<ReconciliationItem[]> {
    return this.prisma.reconciliationItem.findMany({
      where: {
        severity: input.severity,
        mismatchType: input.mismatchType,
        resolvedAt: input.status === 'OPEN' ? null : input.status === 'RESOLVED' ? { not: null } : undefined,
      },
      orderBy: [{ createdAt: 'desc' }],
      take: input.take,
    });
  }

  resolveItem(input: { itemId: string; note: string }): Promise<ReconciliationItem> {
    return this.prisma.reconciliationItem.update({
      where: { id: input.itemId },
      data: {
        resolvedAt: new Date(),
        resolutionNote: input.note.slice(0, 512),
      },
    });
  }

  findUnknownInstructions(input: { olderThan: Date; take: number }) {
    return this.prisma.paymentInstruction.findMany({
      where: {
        status: 'UNKNOWN',
        updatedAt: {
          lte: input.olderThan,
        },
      },
      include: {
        transaction: true,
      },
      orderBy: [{ updatedAt: 'asc' }],
      take: input.take,
    });
  }

  listLedgerEntriesByTransaction(input: { partnerId: string; transactionId: string }) {
    return this.prisma.ledgerEntry.findMany({
      where: {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
      },
    });
  }
}
