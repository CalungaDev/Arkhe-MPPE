import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EscrowEvidenceRepository } from '../../infrastructure/adapters/escrow-evidence.repository';
import { InspectionSessionRepository } from '../../infrastructure/adapters/inspection-session.repository';

export interface TimelineEntry {
  timestamp: string;
  type: 'STATUS_CHANGE' | 'EVIDENCE' | 'INSPECTION' | 'PAYMENT_INSTRUCTION' | 'EVENT';
  actor?: string;
  fromStatus?: string;
  toStatus?: string;
  reason?: string;
  evidenceType?: string;
  metadata?: unknown;
}

@Injectable()
export class TimelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly evidenceRepository: EscrowEvidenceRepository,
    private readonly inspectionSessionRepository: InspectionSessionRepository,
  ) {}

  async buildTimeline(escrowId: string): Promise<TimelineEntry[]> {
    const [auditLogs, evidence, inspectionSessions, paymentInstructions] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { transactionId: escrowId },
        orderBy: [{ createdAt: 'asc' }],
        select: {
          action: true,
          fromStatus: true,
          toStatus: true,
          actorType: true,
          actorId: true,
          reason: true,
          metadata: true,
          createdAt: true,
        },
      }),
      this.evidenceRepository.findByEscrowId(escrowId),
      this.inspectionSessionRepository.findByEscrowId(escrowId),
      this.prisma.paymentInstruction.findMany({
        where: { transactionId: escrowId },
        orderBy: [{ createdAt: 'asc' }],
        select: {
          id: true,
          type: true,
          status: true,
          amountMinor: true,
          currency: true,
          providerCode: true,
          providerReference: true,
          failureCode: true,
          failureMessage: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    const entries: TimelineEntry[] = [];

    for (const log of auditLogs) {
      entries.push({
        timestamp: log.createdAt.toISOString(),
        type: 'STATUS_CHANGE',
        actor: log.actorId ?? undefined,
        fromStatus: log.fromStatus ?? undefined,
        toStatus: log.toStatus ?? undefined,
        reason: log.reason ?? undefined,
        metadata: log.metadata,
      });
    }

    for (const ev of evidence) {
      entries.push({
        timestamp: ev.createdAt.toISOString(),
        type: 'EVIDENCE',
        actor: ev.actor,
        evidenceType: ev.type,
        metadata: ev.metadata,
      });
    }

    for (const session of inspectionSessions) {
      entries.push({
        timestamp: session.createdAt.toISOString(),
        type: 'INSPECTION',
        metadata: {
          sessionId: session.id,
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
          acceptedAt: session.acceptedAt?.toISOString() ?? null,
          acceptedBy: session.acceptedBy ?? null,
          autoReleased: session.autoReleased,
        },
      });
    }

    for (const pi of paymentInstructions) {
      entries.push({
        timestamp: pi.createdAt.toISOString(),
        type: 'PAYMENT_INSTRUCTION',
        metadata: {
          instructionId: pi.id,
          type: pi.type,
          status: pi.status,
          amountMinor: pi.amountMinor.toString(),
          currency: pi.currency,
          providerCode: pi.providerCode,
          providerReference: pi.providerReference ?? null,
          failureCode: pi.failureCode ?? null,
          failureMessage: pi.failureMessage ?? null,
        },
      });
    }

    entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    return entries;
  }
}
