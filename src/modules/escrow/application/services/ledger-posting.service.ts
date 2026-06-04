import { Injectable } from '@nestjs/common';
import { EscrowStatus, Prisma } from '@prisma/client';
import { LedgerService } from '../../../ledger/application/ledger.service';

type StatusTransitionLedgerInput = {
  partnerId: string;
  transactionId: string;
  fromStatus: EscrowStatus;
  toStatus: EscrowStatus;
  amountMinor: bigint;
  currency: string;
  feeMinor?: bigint;
};

@Injectable()
export class LedgerPostingService {
  constructor(private readonly ledgerService: LedgerService) {}

  async recordForStatusTransition(tx: Prisma.TransactionClient, input: StatusTransitionLedgerInput): Promise<void> {
    await this.ledgerService.recordForStatusTransition(tx, input);
  }

  extractArkheFeeMinor(metadata: Prisma.JsonValue | null, amountMinor: bigint): bigint {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      return 0n;
    }

    const objectMetadata = metadata as Record<string, unknown>;
    const rawFeeMinor = objectMetadata.arkheFeeMinor ?? objectMetadata.feeArkheMinor ?? objectMetadata.feeMinor;

    if (typeof rawFeeMinor === 'string' && /^[0-9]+$/.test(rawFeeMinor)) {
      const parsed = BigInt(rawFeeMinor);
      return parsed > amountMinor ? amountMinor : parsed;
    }

    if (typeof rawFeeMinor === 'number' && Number.isInteger(rawFeeMinor) && rawFeeMinor >= 0) {
      const parsed = BigInt(rawFeeMinor);
      return parsed > amountMinor ? amountMinor : parsed;
    }

    return 0n;
  }
}
