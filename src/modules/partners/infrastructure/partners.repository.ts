import { Injectable } from '@nestjs/common';
import { Partner, PartnerApiKey, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PartnersRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.PartnerCreateInput): Promise<Partner> {
    return this.prisma.partner.create({ data });
  }

  findActiveById(id: string): Promise<Partner | null> {
    return this.prisma.partner.findUnique({ where: { id } });
  }

  findById(id: string): Promise<Partner | null> {
    return this.prisma.partner.findUnique({ where: { id } });
  }

  createApiKey(data: Prisma.PartnerApiKeyUncheckedCreateInput): Promise<PartnerApiKey> {
    return this.prisma.partnerApiKey.create({ data });
  }

  listApiKeys(partnerId: string): Promise<PartnerApiKey[]> {
    return this.prisma.partnerApiKey.findMany({
      where: { partnerId },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  findApiKeyById(partnerId: string, keyId: string): Promise<PartnerApiKey | null> {
    return this.prisma.partnerApiKey.findFirst({
      where: {
        id: keyId,
        partnerId,
      },
    });
  }

  revokeApiKey(input: {
    partnerId: string;
    keyId: string;
    revokedReason?: string;
    revokedAt: Date;
  }): Promise<PartnerApiKey> {
    return this.prisma.partnerApiKey.update({
      where: { id: input.keyId },
      data: {
        status: 'REVOKED',
        revokedAt: input.revokedAt,
        revokedReason: input.revokedReason,
      },
    });
  }
}
