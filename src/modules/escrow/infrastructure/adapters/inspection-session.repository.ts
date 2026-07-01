import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

@Injectable()
export class InspectionSessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEscrowId(escrowId: string) {
    return this.prisma.inspectionSession.findMany({
      where: { escrowId },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async findActiveByEscrowId(escrowId: string) {
    return this.prisma.inspectionSession.findFirst({
      where: {
        escrowId,
        acceptedAt: null,
        endsAt: { gte: new Date() },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async create(input: { escrowId: string; startsAt: Date; endsAt: Date }) {
    return this.prisma.inspectionSession.create({
      data: {
        escrowId: input.escrowId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      },
    });
  }

  async accept(sessionId: string, acceptedBy: string) {
    return this.prisma.inspectionSession.update({
      where: { id: sessionId },
      data: {
        acceptedAt: new Date(),
        acceptedBy,
      },
    });
  }

  async markAutoReleased(sessionId: string) {
    return this.prisma.inspectionSession.update({
      where: { id: sessionId },
      data: {
        autoReleased: true,
        acceptedAt: new Date(),
        acceptedBy: 'system',
      },
    });
  }
}
