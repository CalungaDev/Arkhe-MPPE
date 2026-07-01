import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

@Injectable()
export class EscrowEvidenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEscrowId(escrowId: string) {
    return this.prisma.escrowEvidence.findMany({
      where: { escrowId },
      orderBy: [{ createdAt: 'asc' }],
    });
  }

  async record(input: {
    escrowId: string;
    actor: string;
    type: string;
    storageUrl?: string;
    checksum?: string;
    metadata?: Record<string, unknown>;
  }) {
    return this.prisma.escrowEvidence.create({
      data: {
        escrowId: input.escrowId,
        actor: input.actor,
        type: input.type as any,
        storageUrl: input.storageUrl ?? null,
        checksum: input.checksum ?? null,
        metadata: input.metadata as any ?? null,
      },
    });
  }
}
