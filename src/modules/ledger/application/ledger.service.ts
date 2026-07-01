import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { EscrowStatus, LedgerAccountType, LedgerDirection, Prisma } from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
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

    const now = new Date();
    const latest = await this.ledgerRepository.findLatestByTransaction(tx, input.transactionId);
    let previousHash: string | null = latest?.ledgerHash ?? null;

    const entries: Prisma.LedgerEntryCreateManyInput[] = [
      {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        direction: LedgerDirection.DEBIT,
        accountType: input.debitAccountType,
        amountMinor: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
        createdAt: now,
        ledgerHash: null as unknown as string, // placeholder, sera sobrescrito abaixo
      },
      {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        direction: LedgerDirection.CREDIT,
        accountType: input.creditAccountType,
        amountMinor: input.amountMinor,
        currency: input.currency,
        reference: input.reference,
        createdAt: now,
        ledgerHash: null as unknown as string, // placeholder, sera sobrescrito abaixo
      },
    ];

    this.assertBalancedEntries(entries);

    // Encadeia hash chain: cada entrada recebe ledgerHash = sha256(dados + hash anterior)
    for (const entry of entries) {
      const computedHash = this.calculateLedgerHash({
        partnerId: entry.partnerId,
        transactionId: entry.transactionId,
        direction: entry.direction,
        accountType: entry.accountType,
        amountMinor: entry.amountMinor.toString(),
        currency: entry.currency,
        reference: entry.reference,
        createdAt: (entry.createdAt as Date).toISOString(),
        previousHash,
      });
      entry.ledgerHash = computedHash;
      previousHash = computedHash;
    }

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

  // --- Hash chain ---

  async validateLedgerChainIntegrity(
    tx: Prisma.TransactionClient,
    transactionId: string,
  ): Promise<{ isValid: true; totalEntries: number }> {
    const entries = await tx.ledgerEntry.findMany({
      where: { transactionId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    let expectedPreviousHash: string | null = null;

    for (const entry of entries) {
      const calculatedHash = this.calculateLedgerHash({
        partnerId: entry.partnerId,
        transactionId: entry.transactionId,
        direction: entry.direction,
        accountType: entry.accountType,
        amountMinor: entry.amountMinor.toString(),
        currency: entry.currency,
        reference: entry.reference,
        createdAt: entry.createdAt.toISOString(),
        previousHash: expectedPreviousHash,
      });

      if ((entry.ledgerHash ?? null) !== calculatedHash) {
        throw new DomainError(
          'LEDGER_CHAIN_INTEGRITY_FAILED',
          'Falha na integridade da cadeia de hash do ledger.',
          { transactionId, corruptedEntryId: entry.id },
        );
      }

      expectedPreviousHash = entry.ledgerHash;
    }

    return { isValid: true, totalEntries: entries.length };
  }

  private calculateLedgerHash(input: {
    partnerId: string;
    transactionId: string;
    direction: string;
    accountType: string;
    amountMinor: string;
    currency: string;
    reference: string;
    createdAt: string;
    previousHash: string | null;
  }): string {
    const canonicalPayload = this.stableStringify(input);
    return createHash('sha256').update(canonicalPayload).digest('hex');
  }

  private stableStringify(value: unknown): string {
    return JSON.stringify(this.normalizeValue(value));
  }

  private normalizeValue(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value ?? null;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.normalizeValue(item));
    }

    if (typeof value === 'object') {
      const objectValue = value as Record<string, unknown>;
      const keys = Object.keys(objectValue).sort();
      const normalized: Record<string, unknown> = {};
      for (const key of keys) {
        normalized[key] = this.normalizeValue(objectValue[key]);
      }
      return normalized;
    }

    return value;
  }
}
