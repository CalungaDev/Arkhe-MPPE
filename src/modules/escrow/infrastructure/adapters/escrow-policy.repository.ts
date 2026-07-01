import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../../../prisma/prisma.service";

@Injectable()
export class EscrowPolicyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string) {
    return this.prisma.escrowPolicy.findUnique({ where: { id } });
  }

  async findByPartnerId(partnerId: string) {
    return this.prisma.escrowPolicy.findMany({
      where: { partnerId },
      orderBy: [{ createdAt: "desc" }],
    });
  }

  async findDefaultByPartnerId(partnerId: string) {
    return this.prisma.escrowPolicy.findFirst({
      where: { partnerId },
      orderBy: [{ createdAt: "asc" }],
    });
  }

  async create(input: {
    partnerId: string;
    name: string;
    inspectionWindowHours?: number;
    autoRelease?: boolean;
    allowPartialRefund?: boolean;
    requiresProof?: boolean;
    maxDisputeDays?: number;
    refundMode?: string;
    deliveryConfirmation?: string;
  }) {
    return this.prisma.escrowPolicy.create({
      data: {
        partnerId: input.partnerId,
        name: input.name,
        inspectionWindowHours: input.inspectionWindowHours ?? 72,
        autoRelease: input.autoRelease ?? true,
        allowPartialRefund: input.allowPartialRefund ?? false,
        requiresProof: input.requiresProof ?? true,
        maxDisputeDays: input.maxDisputeDays ?? 7,
        refundMode: input.refundMode ?? "FULL",
        deliveryConfirmation: input.deliveryConfirmation ?? "BUYER",
      },
    });
  }

  async update(id: string, input: {
    name?: string;
    inspectionWindowHours?: number;
    autoRelease?: boolean;
    allowPartialRefund?: boolean;
    requiresProof?: boolean;
    maxDisputeDays?: number;
    refundMode?: string;
    deliveryConfirmation?: string;
  }) {
    return this.prisma.escrowPolicy.update({
      where: { id },
      data: input,
    });
  }
}
