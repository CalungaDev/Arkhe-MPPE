import { Injectable } from '@nestjs/common';
import { AuditExportBatch, AuditLog, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class AuditExportRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLastBatch(): Promise<AuditExportBatch | null> {
    return this.prisma.auditExportBatch.findFirst({
      orderBy: [{ exportedAt: 'desc' }],
    });
  }

  listBatches(take: number): Promise<AuditExportBatch[]> {
    return this.prisma.auditExportBatch.findMany({
      orderBy: [{ exportedAt: 'desc' }],
      take,
    });
  }

  findBatchById(id: string): Promise<AuditExportBatch | null> {
    return this.prisma.auditExportBatch.findUnique({ where: { id } });
  }

  createBatch(data: Prisma.AuditExportBatchUncheckedCreateInput): Promise<AuditExportBatch> {
    return this.prisma.auditExportBatch.create({ data });
  }

  markVerified(id: string): Promise<AuditExportBatch> {
    return this.prisma.auditExportBatch.update({
      where: { id },
      data: { verifiedAt: new Date() },
    });
  }

  async fetchLogsForNextBatch(input: { fromCreatedAt?: Date; take: number }): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: {
        createdAt: input.fromCreatedAt ? { gt: input.fromCreatedAt } : undefined,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: input.take,
    });
  }

  async fetchLogsForBatchWindow(input: {
    fromCreatedAt: Date;
    toCreatedAt: Date;
    recordCount: number;
  }): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: {
        createdAt: {
          gte: input.fromCreatedAt,
          lte: input.toCreatedAt,
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: input.recordCount,
    });
  }
}
