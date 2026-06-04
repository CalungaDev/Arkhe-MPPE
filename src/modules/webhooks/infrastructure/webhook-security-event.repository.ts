import { Injectable } from '@nestjs/common';
import { Prisma, WebhookSecurityEvent } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class WebhookSecurityEventRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.WebhookSecurityEventUncheckedCreateInput): Promise<WebhookSecurityEvent> {
    return this.prisma.webhookSecurityEvent.create({ data });
  }
}
