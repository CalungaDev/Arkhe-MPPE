import { PaymentInstruction } from '@prisma/client';
import { PaymentInstructionResponseDto } from '../dto/payment-instruction-response.dto';

export function toPaymentInstructionResponse(
  instruction: PaymentInstruction,
): PaymentInstructionResponseDto {
  return {
    id: instruction.id,
    transactionId: instruction.transactionId,
    type: instruction.type,
    amountMinor: instruction.amountMinor.toString(),
    currency: instruction.currency,
    status: instruction.status,
    providerCode: instruction.providerCode,
    providerReference: instruction.providerReference,
    idempotencyKey: instruction.idempotencyKey,
    createdAt: instruction.createdAt.toISOString(),
    updatedAt: instruction.updatedAt.toISOString(),
    failureCode: instruction.failureCode,
    failureMessage: instruction.failureMessage,
  };
}
