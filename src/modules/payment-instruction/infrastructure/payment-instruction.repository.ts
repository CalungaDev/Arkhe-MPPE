import { Injectable } from '@nestjs/common';
import { PaymentInstruction, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PaymentInstructionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByProviderIdempotency(
    partnerId: string,
    providerCode: string,
    idempotencyKey: string,
  ): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        providerCode,
        idempotencyKey,
      },
    });
  }

  findProcessingReleaseByTransaction(partnerId: string, transactionId: string): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        transactionId,
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.PROCESSING,
      },
    });
  }

  create(data: Prisma.PaymentInstructionUncheckedCreateInput): Promise<PaymentInstruction> {
    return this.prisma.paymentInstruction.create({ data });
  }

  createInTransaction(
    tx: Prisma.TransactionClient,
    data: Prisma.PaymentInstructionUncheckedCreateInput,
  ): Promise<PaymentInstruction> {
    return tx.paymentInstruction.create({ data });
  }

  update(
    id: string,
    data: Prisma.PaymentInstructionUncheckedUpdateInput,
  ): Promise<PaymentInstruction> {
    return this.prisma.paymentInstruction.update({
      where: { id },
      data,
    });
  }

  updateInTransaction(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.PaymentInstructionUncheckedUpdateInput,
  ): Promise<PaymentInstruction> {
    return tx.paymentInstruction.update({
      where: { id },
      data,
    });
  }
}
