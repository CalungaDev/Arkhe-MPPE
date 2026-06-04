import { Injectable } from '@nestjs/common';
import { EscrowStatus, LedgerAccountType, LedgerDirection, Prisma } from '@prisma/client';
import { LedgerRepository } from '../infrastructure/ledger.repository';

type StatusTransitionLedgerInput = {
  partnerId: string;
  transactionId: string;
  fromStatus: EscrowStatus;
  toStatus: EscrowStatus;
  amountMinor: bigint;
  currency: string;
  feeMinor?: bigint;
};

type DoubleEntryInput = {
  partnerId: string;
  transactionId: string;
  amountMinor: bigint;
  currency: string;
  debitAccountType: LedgerAccountType;
  creditAccountType: LedgerAccountType;
  reference: string;
};

@Injectable()
export class LedgerService {
  constructor(private readonly ledgerRepository: LedgerRepository) {}

  async recordForStatusTransition(
    tx: Prisma.TransactionClient,
    input: StatusTransitionLedgerInput,
  ): Promise<void> {
    switch (input.toStatus) {
      case EscrowStatus.FUNDS_SECURED:
        await this.applyDoubleEntry(tx, {
          partnerId: input.partnerId,
          transactionId: input.transactionId,
          amountMinor: input.amountMinor,
          currency: input.currency,
          debitAccountType: LedgerAccountType.BUYER,
          creditAccountType: LedgerAccountType.ESCROW_CONTROL,
          reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
        });
        return;
      case EscrowStatus.COMPLETED:
        await this.recordCompletionEntries(tx, input);
        return;
      case EscrowStatus.REFUNDED:
        await this.applyDoubleEntry(tx, {
          partnerId: input.partnerId,
          transactionId: input.transactionId,
          amountMinor: input.amountMinor,
          currency: input.currency,
          debitAccountType: LedgerAccountType.ESCROW_CONTROL,
          creditAccountType: LedgerAccountType.BUYER,
          reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
        });
        return;
      default:
        return;
    }
  }

  // Exemplo de chamada no EscrowService:
  // await this.ledgerService.recordForStatusTransition(tx, {...})
  private async applyDoubleEntry(
    tx: Prisma.TransactionClient,
    input: DoubleEntryInput,
  ): Promise<void> {
    if (input.amountMinor <= 0n) {
      return;
    }

    const entries: Prisma.LedgerEntryCreateManyInput[] = [
      {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        direction: LedgerDirection.DEBIT,
        accountType: input.debitAccountType,
        amountMinor: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
      },
      {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        direction: LedgerDirection.CREDIT,
        accountType: input.creditAccountType,
        amountMinor: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
      },
    ];

    this.assertBalancedEntries(entries);
    await this.ledgerRepository.createMany(tx, entries);
  }

  private async recordCompletionEntries(
    tx: Prisma.TransactionClient,
    input: StatusTransitionLedgerInput,
  ): Promise<void> {
    const feeMinor = this.normalizeFeeMinor(input.feeMinor, input.amountMinor);
    const sellerAmountMinor = input.amountMinor - feeMinor;

    if (sellerAmountMinor > 0n) {
      await this.applyDoubleEntry(tx, {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        amountMinor: sellerAmountMinor,
        currency: input.currency,
        debitAccountType: LedgerAccountType.ESCROW_CONTROL,
        creditAccountType: LedgerAccountType.SELLER,
        reference: `STATUS:${input.fromStatus}->${input.toStatus}:SELLER`,
      });
    }

    if (feeMinor > 0n) {
      await this.applyDoubleEntry(tx, {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        amountMinor: feeMinor,
        currency: input.currency,
        debitAccountType: LedgerAccountType.ESCROW_CONTROL,
        creditAccountType: LedgerAccountType.FEE_ARKHE,
        reference: `STATUS:${input.fromStatus}->${input.toStatus}:FEE_ARKHE`,
      });
    }
  }

  private normalizeFeeMinor(feeMinor: bigint | undefined, amountMinor: bigint): bigint {
    if (!feeMinor || feeMinor <= 0n) {
      return 0n;
    }

    if (feeMinor >= amountMinor) {
      return amountMinor;
    }

    return feeMinor;
  }

  private assertBalancedEntries(entries: Prisma.LedgerEntryCreateManyInput[]): void {
    let signedTotal = 0n;

    for (const entry of entries) {
      if (entry.amountMinor <= 0n) {
        throw new Error('Lancamento de ledger invalido: amountMinor deve ser positivo.');
      }

      const amountMinor = BigInt(entry.amountMinor);
      signedTotal += entry.direction === LedgerDirection.DEBIT ? amountMinor : -amountMinor;
    }

    if (signedTotal !== 0n) {
      throw new Error('Lancamento de ledger invalido: partida dobrada desbalanceada.');
    }
  }
}
