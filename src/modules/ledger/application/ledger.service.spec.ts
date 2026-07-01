import { EscrowStatus, LedgerAccountType, LedgerDirection, Prisma } from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
import { LedgerRepository } from '../infrastructure/ledger.repository';
import { LedgerService } from './ledger.service';

type StoredEntry = {
  id: string;
  partnerId: string;
  transactionId: string;
  direction: LedgerDirection;
  accountType: LedgerAccountType;
  amountMinor: bigint;
  currency: string;
  reference: string;
  ledgerHash: string | null;
  createdAt: Date;
};

describe('LedgerService - Hash Chain', () => {
  function buildService() {
    const storedEntries: StoredEntry[] = [];
    let entrySeq = 0;

    const ledgerRepository = {
      findLatestByTransaction: jest.fn(
        async (_tx: unknown, transactionId: string) => {
          const entriesForTx = storedEntries.filter(
            (e) => e.transactionId === transactionId,
          );
          if (entriesForTx.length === 0) return null;
          const latest = entriesForTx[entriesForTx.length - 1];
          return { ledgerHash: latest.ledgerHash };
        },
      ),
      createMany: jest.fn(
        async (_tx: unknown, data: Prisma.LedgerEntryCreateManyInput[]) => {
          for (const entry of data) {
            entrySeq++;
            const createdAt =
              entry.createdAt instanceof Date
                ? entry.createdAt
                : new Date();
            storedEntries.push({
              id: 'ledger-' + String(entrySeq),
              partnerId: entry.partnerId,
              transactionId: entry.transactionId,
              direction: entry.direction,
              accountType: entry.accountType,
              amountMinor: BigInt(entry.amountMinor),
              currency: entry.currency,
              reference: entry.reference,
              ledgerHash: (entry.ledgerHash as string) ?? null,
              createdAt,
            });
          }
          return { count: data.length };
        },
      ),
    };

    const service = new LedgerService(
      ledgerRepository as unknown as LedgerRepository,
    );

    return { service, ledgerRepository, storedEntries };
  }

  it('deve gerar ledgerHash encadeado para cada entrada de partida dobrada', async () => {
    const { service, storedEntries } = buildService();
    const tx = {} as Prisma.TransactionClient;

    await service.recordForStatusTransition(tx, {
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      fromStatus: EscrowStatus.PENDING_DEPOSIT,
      toStatus: EscrowStatus.FUNDS_SECURED,
      amountMinor: 25000000n,
      currency: 'AOA',
    });

    expect(storedEntries.length).toBe(2);

    const debitEntry = storedEntries[0];
    const creditEntry = storedEntries[1];
    expect(debitEntry.ledgerHash).toBeTruthy();
    expect(creditEntry.ledgerHash).toBeTruthy();
    expect(debitEntry.ledgerHash).not.toBe(creditEntry.ledgerHash);

    await service.recordForStatusTransition(tx, {
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      fromStatus: EscrowStatus.DISPATCHED,
      toStatus: EscrowStatus.COMPLETED,
      amountMinor: 25000000n,
      currency: 'AOA',
      feeMinor: 1000000n,
    });

    expect(storedEntries.length).toBe(6);

    const hashes = storedEntries.map((e) => e.ledgerHash);
    const uniqueHashes = new Set(hashes);
    expect(uniqueHashes.size).toBe(hashes.length);
  });

  it('validateLedgerChainIntegrity deve passar para cadeia integra', async () => {
    const { service, storedEntries } = buildService();
    const tx = {} as Prisma.TransactionClient;

    await service.recordForStatusTransition(tx, {
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      fromStatus: EscrowStatus.PENDING_DEPOSIT,
      toStatus: EscrowStatus.FUNDS_SECURED,
      amountMinor: 25000000n,
      currency: 'AOA',
    });

    const findMany = jest.fn(async () =>
      storedEntries.map((e) => ({ ...e, createdAt: e.createdAt })),
    );

    const validateTx = {
      ledgerEntry: { findMany },
    } as unknown as Prisma.TransactionClient;

    const result = await service.validateLedgerChainIntegrity(
      validateTx,
      '5261c1db-14cc-46cd-b13c-48f4c261dc63',
    );
    expect(result.isValid).toBe(true);
    expect(result.totalEntries).toBe(2);
  });

  it('validateLedgerChainIntegrity deve lancar DomainError para cadeia corrompida', async () => {
    const { service, storedEntries } = buildService();
    const tx = {} as Prisma.TransactionClient;

    await service.recordForStatusTransition(tx, {
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      fromStatus: EscrowStatus.PENDING_DEPOSIT,
      toStatus: EscrowStatus.FUNDS_SECURED,
      amountMinor: 25000000n,
      currency: 'AOA',
    });

    storedEntries[1].ledgerHash =
      'hash_corrompido_00000000000000000000000000000000000000000000000';

    const findMany = jest.fn(async () =>
      storedEntries.map((e) => ({ ...e, createdAt: e.createdAt })),
    );

    const validateTx = {
      ledgerEntry: { findMany },
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.validateLedgerChainIntegrity(
        validateTx,
        '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      ),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
