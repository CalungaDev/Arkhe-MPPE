import { Injectable } from '@nestjs/common';
import { PaymentInstruction, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { PaymentInstructionRepository } from '../infrastructure/payment-instruction.repository';

@Injectable()
export class PaymentInstructionService {
  constructor(private readonly paymentInstructionRepository: PaymentInstructionRepository) {}

  createDepositInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partnerId: string;
      transactionId: string;
      amountMinor: bigint;
      currency: string;
      providerCode: string;
      idempotencyKey: string;
    },
  ): Promise<PaymentInstruction> {
    return this.paymentInstructionRepository.createInTransaction(tx, {
      partnerId: input.partnerId,
      transactionId: input.transactionId,
      type: PaymentInstructionType.DEPOSIT,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: PaymentInstructionStatus.PENDING,
      providerCode: input.providerCode,
      idempotencyKey: input.idempotencyKey,
    });
  }

  attachProviderReferenceInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      instructionId: string;
      providerReference: string;
    },
  ): Promise<PaymentInstruction> {
    return this.paymentInstructionRepository.updateInTransaction(tx, input.instructionId, {
      providerReference: input.providerReference,
    });
  }

  update(
    instructionId: string,
    data: Prisma.PaymentInstructionUncheckedUpdateInput,
  ): Promise<PaymentInstruction> {
    return this.paymentInstructionRepository.update(instructionId, data);
  }
}
