import { Injectable } from '@nestjs/common';
import { AuditAction, AuditActorType, EscrowStatus, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { DomainError } from '../../common/errors/domain-error';
import { PrismaService } from '../../prisma/prisma.service';

type RecordAuditInput = {
  partnerId: string;
  transactionId?: string;
  action: AuditAction;
  actorType: AuditActorType;
  actorId?: string;
  fromStatus?: EscrowStatus;
  toStatus?: EscrowStatus;
  reason?: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
  metadata?: Prisma.InputJsonValue;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  record(input: RecordAuditInput) {
    return this.prisma.$transaction(
      (tx) => this.recordInTransaction(tx, input),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async recordInTransaction(tx: Prisma.TransactionClient, input: RecordAuditInput) {
    const now = new Date();
    const previous = await tx.auditLog.findFirst({
      where: { partnerId: input.partnerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { currentHash: true },
    });

    const previousHash = previous?.currentHash ?? null;
    const currentHash = this.calculateChainHash({
      input,
      timestamp: now.toISOString(),
      previousHash,
    });

    return tx.auditLog.create({
      data: {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        action: input.action,
        actorType: input.actorType,
        actorId: input.actorId,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        reason: input.reason,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        requestId: input.requestId,
        previousHash,
        currentHash,
        metadata: input.metadata,
        createdAt: now,
      },
    });
  }

  async validateChainIntegrity(partnerId: string): Promise<{ isValid: true; totalLogs: number }> {
    const logs = await this.prisma.auditLog.findMany({
      where: { partnerId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    let expectedPreviousHash: string | null = null;

    for (const log of logs) {
      const calculatedHash = this.calculateChainHash({
        input: {
          partnerId: log.partnerId,
          transactionId: log.transactionId ?? undefined,
          action: log.action,
          actorType: log.actorType,
          actorId: log.actorId ?? undefined,
          fromStatus: log.fromStatus ?? undefined,
          toStatus: log.toStatus ?? undefined,
          reason: log.reason ?? undefined,
          ipAddress: log.ipAddress ?? undefined,
          userAgent: log.userAgent ?? undefined,
          requestId: log.requestId ?? undefined,
          metadata: log.metadata ?? undefined,
        },
        timestamp: log.createdAt.toISOString(),
        previousHash: expectedPreviousHash,
      });

      const previousHashMatches = (log.previousHash ?? null) === expectedPreviousHash;
      const currentHashMatches = log.currentHash === calculatedHash;

      if (!previousHashMatches || !currentHashMatches) {
        throw new DomainError('AUDIT_CHAIN_INTEGRITY_FAILED', 'Falha na integridade da cadeia de auditoria.', {
          partnerId,
          corruptedLogId: log.id,
        });
      }

      expectedPreviousHash = log.currentHash;
    }

    return { isValid: true, totalLogs: logs.length };
  }

  private calculateChainHash(input: {
    input: RecordAuditInput;
    timestamp: string;
    previousHash: string | null;
  }): string {
    const canonicalPayload = this.stableStringify({
      partnerId: input.input.partnerId,
      transactionId: input.input.transactionId ?? null,
      action: input.input.action,
      actorType: input.input.actorType,
      actorId: input.input.actorId ?? null,
      fromStatus: input.input.fromStatus ?? null,
      toStatus: input.input.toStatus ?? null,
      reason: input.input.reason ?? null,
      ipAddress: input.input.ipAddress ?? null,
      userAgent: input.input.userAgent ?? null,
      requestId: input.input.requestId ?? null,
      metadata: input.input.metadata ?? null,
      timestamp: input.timestamp,
      previousHash: input.previousHash,
    });

    return createHash('sha256').update(canonicalPayload).digest('hex');
  }

  private stableStringify(value: unknown): string {
    return JSON.stringify(this.normalizeValue(value));
  }

  private normalizeValue(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value ?? null;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.normalizeValue(item));
    }

    if (typeof value === 'object') {
      const objectValue = value as Record<string, unknown>;
      const keys = Object.keys(objectValue).sort();
      const normalized: Record<string, unknown> = {};
      for (const key of keys) {
        normalized[key] = this.normalizeValue(objectValue[key]);
      }
      return normalized;
    }

    return value;
  }
}
