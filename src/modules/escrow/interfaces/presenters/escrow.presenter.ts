import { EscrowTransaction } from '@prisma/client';
import { EscrowResponseDto } from '../dto/escrow-response.dto';
import { resolveEscrowStrategyFromMetadata } from '../../domain/escrow-strategy';

export function toEscrowResponse(transaction: EscrowTransaction): EscrowResponseDto {
  return {
    id: transaction.id,
    externalReference: transaction.externalReference,
    amountMinor: transaction.amountMinor.toString(),
    currency: transaction.currency,
    status: transaction.status,
    version: transaction.version,
    buyerReference: transaction.buyerReference,
    sellerReference: transaction.sellerReference,
    escrowStrategy: resolveEscrowStrategyFromMetadata(transaction.metadata),
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
  };
}
