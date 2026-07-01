jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  EscrowStatus: {
    PENDING_DEPOSIT: 'PENDING_DEPOSIT',
    FUNDS_SECURED: 'FUNDS_SECURED',
    DEPOSIT_FAILED: 'DEPOSIT_FAILED',
    DEPOSIT_EXPIRED: 'DEPOSIT_EXPIRED',
    DISPATCHED: 'DISPATCHED',
    DELIVERED: 'DELIVERED',
    RELEASE_PENDING: 'RELEASE_PENDING',
    RELEASE_FAILED: 'RELEASE_FAILED',
    COMPLETED: 'COMPLETED',
    DISPUTE: 'DISPUTE',
    REFUND_PENDING: 'REFUND_PENDING',
    REFUND_FAILED: 'REFUND_FAILED',
    REFUNDED: 'REFUNDED',
    CANCELLED: 'CANCELLED',
    MANUAL_REVIEW: 'MANUAL_REVIEW',
  },
  PartnerStatus: {
    ACTIVE: 'ACTIVE',
    SUSPENDED: 'SUSPENDED',
    DISABLED: 'DISABLED',
    INACTIVE: 'INACTIVE',
  },
  PaymentInstructionStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SUCCEEDED: 'SUCCEEDED',
    FAILED: 'FAILED',
    UNKNOWN: 'UNKNOWN',
  },
  PaymentInstructionType: {
    DEPOSIT: 'DEPOSIT',
    RELEASE: 'RELEASE',
    REFUND: 'REFUND',
  },
  ReconciliationMismatchType: {
    MISSING_IN_PROVIDER: 'MISSING_IN_PROVIDER',
    MISSING_IN_ARKHE: 'MISSING_IN_ARKHE',
    AMOUNT_MISMATCH: 'AMOUNT_MISMATCH',
    CURRENCY_MISMATCH: 'CURRENCY_MISMATCH',
    STATUS_MISMATCH: 'STATUS_MISMATCH',
    DUPLICATE_PROVIDER_REFERENCE: 'DUPLICATE_PROVIDER_REFERENCE',
    LEDGER_OUT_OF_BALANCE: 'LEDGER_OUT_OF_BALANCE',
    ESCROW_STATE_INCONSISTENT: 'ESCROW_STATE_INCONSISTENT',
    UNKNOWN_PAYMENT_INSTRUCTION: 'UNKNOWN_PAYMENT_INSTRUCTION',
  },
  ReconciliationSeverity: {
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
    CRITICAL: 'CRITICAL',
  },
  AuditActorType: {
    PARTNER: 'PARTNER',
    SYSTEM: 'SYSTEM',
    ADMIN: 'ADMIN',
    WEBHOOK: 'WEBHOOK',
  },
  Prisma: {
    TransactionIsolationLevel: {
      Serializable: 'Serializable',
    },
  },
}));

import {
  EscrowStatus,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  ReconciliationMismatchType,
  ReconciliationSeverity,
} from '@prisma/client';
import { ReconciliationService } from './reconciliation.service';

describe('ReconciliationService', () => {
  it('deve filtrar por providerCode resolvido quando providerCode nao e informado', async () => {
    const instruction = {
      id: 'pi-default-provider',
      partnerId: 'partner-1',
      transactionId: 'trx-default-provider',
      type: PaymentInstructionType.DEPOSIT,
      status: PaymentInstructionStatus.PROCESSING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: 'prov-default',
      idempotencyKey: 'idem-default-provider',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date('2026-04-26T10:00:00.000Z'),
      updatedAt: new Date('2026-04-26T10:00:00.000Z'),
      transaction: {
        status: EscrowStatus.FUNDS_SECURED,
      },
    };

    const prisma = {
      partner: {
        findUnique: jest.fn(async () => ({
          id: 'partner-1',
          code: 'partner-1',
          name: 'Partner 1',
          status: PartnerStatus.ACTIVE,
          defaultProviderCode: 'SANDBOX_PSP',
        })),
      },
      paymentInstruction: {
        findMany: jest.fn(async () => [instruction]),
      },
    };

    const repository = {
      createRun: jest.fn(async () => ({ id: 'run-default-provider' })),
      completeRun: jest.fn(async () => ({})),
      failRun: jest.fn(async () => ({})),
      findRunById: jest.fn(async () => ({ id: 'run-default-provider', items: [] })),
      createItem: jest.fn(async () => ({})),
      listLedgerEntriesByTransaction: jest.fn(async () => [
        { direction: 'DEBIT', amountMinor: 1000n },
        { direction: 'CREDIT', amountMinor: 1000n },
      ]),
      findUnknownInstructions: jest.fn(async () => []),
      listRuns: jest.fn(),
      listItems: jest.fn(),
      resolveItem: jest.fn(),
      claimReconciliationBatch: jest.fn().mockResolvedValue([]),
    };

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'PROCESSING',
      })),
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn(() => undefined),
    };

    const service = new ReconciliationService(
      prisma as never,
      repository as never,
      paymentOrchestrator as never,
      escrowService as never,
      configService as never,
      {} as never,
    );

    await service.runManual({
      partnerId: 'partner-1',
      businessDate: new Date('2026-04-26T00:00:00.000Z'),
    });

    const findManyCall = (prisma.paymentInstruction.findMany as jest.Mock).mock.calls[0]?.[0];
    expect(findManyCall.where.providerCode).toBe('SANDBOX_PSP');
  });

  it('deve resolver PaymentInstruction UNKNOWN quando provedor retornar SUCCEEDED', async () => {
    const instruction = {
      id: 'pi-1',
      partnerId: 'partner-1',
      transactionId: 'trx-1',
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.UNKNOWN,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: 'prov-1',
      idempotencyKey: 'idem-1',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date('2026-04-26T10:00:00.000Z'),
      updatedAt: new Date('2026-04-26T10:00:00.000Z'),
      transaction: {
        status: EscrowStatus.COMPLETED,
      },
    };

    const prisma = {
      partner: {
        findUnique: jest.fn(async () => ({
          id: 'partner-1',
          code: 'partner-1',
          name: 'Partner 1',
          status: PartnerStatus.ACTIVE,
          defaultProviderCode: 'SANDBOX_PSP',
        })),
      },
      paymentInstruction: {
        findMany: jest.fn(async () => [instruction]),
      },
    };

    const repository = {
      createRun: jest.fn(async () => ({ id: 'run-1' })),
      completeRun: jest.fn(async () => ({})),
      failRun: jest.fn(async () => ({})),
      findRunById: jest.fn(async () => ({ id: 'run-1', items: [] })),
      createItem: jest.fn(async () => ({})),
      listLedgerEntriesByTransaction: jest.fn(async () => [
        { direction: 'DEBIT', amountMinor: 1000n },
        { direction: 'CREDIT', amountMinor: 1000n },
      ]),
      findUnknownInstructions: jest.fn(async () => []),
      listRuns: jest.fn(),
      listItems: jest.fn(),
      resolveItem: jest.fn(),
      claimReconciliationBatch: jest.fn().mockResolvedValue([]),
    };

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'SUCCEEDED',
        providerReference: 'prov-1',
        amountMinor: 1000n,
        currency: 'AOA',
      })),
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn(() => undefined),
    };

    const service = new ReconciliationService(
      prisma as never,
      repository as never,
      paymentOrchestrator as never,
      escrowService as never,
      configService as never,
      {} as never,
    );

    await service.runManual({
      partnerId: 'partner-1',
      providerCode: 'SANDBOX_PSP',
      businessDate: new Date('2026-04-26T00:00:00.000Z'),
    });

    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls[0][0].source).toBe(
      'PAYMENT_RECONCILIATION',
    );
  });

  it('deve criar mismatch de valor e ledger desbalanceado', async () => {
    const instruction = {
      id: 'pi-2',
      partnerId: 'partner-1',
      transactionId: 'trx-2',
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.SUCCEEDED,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: 'prov-2',
      idempotencyKey: 'idem-2',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date('2026-04-26T10:00:00.000Z'),
      updatedAt: new Date('2026-04-26T10:00:00.000Z'),
      transaction: {
        status: EscrowStatus.COMPLETED,
      },
    };

    const prisma = {
      partner: {
        findUnique: jest.fn(async () => ({
          id: 'partner-1',
          code: 'partner-1',
          name: 'Partner 1',
          status: PartnerStatus.ACTIVE,
          defaultProviderCode: 'SANDBOX_PSP',
        })),
      },
      paymentInstruction: {
        findMany: jest.fn(async () => [instruction]),
      },
    };

    const repository = {
      createRun: jest.fn(async () => ({ id: 'run-2' })),
      completeRun: jest.fn(async () => ({})),
      failRun: jest.fn(async () => ({})),
      findRunById: jest.fn(async () => ({ id: 'run-2', items: [] })),
      createItem: jest.fn(async () => ({})),
      listLedgerEntriesByTransaction: jest.fn(async () => [
        { direction: 'DEBIT', amountMinor: 1000n },
      ]),
      findUnknownInstructions: jest.fn(async () => []),
      listRuns: jest.fn(),
      listItems: jest.fn(),
      resolveItem: jest.fn(),
      claimReconciliationBatch: jest.fn().mockResolvedValue([]),
    };

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'SUCCEEDED',
        providerReference: 'prov-2',
        amountMinor: 900n,
        currency: 'AOA',
      })),
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn(() => undefined),
    };

    const service = new ReconciliationService(
      prisma as never,
      repository as never,
      paymentOrchestrator as never,
      escrowService as never,
      configService as never,
      {} as never,
    );

    await service.runManual({
      partnerId: 'partner-1',
      providerCode: 'SANDBOX_PSP',
      businessDate: new Date('2026-04-26T00:00:00.000Z'),
    });

    const mismatchCalls = (repository.createItem as jest.Mock).mock.calls;
    const mismatchTypes = mismatchCalls.map((call) => call[0].mismatchType);
    expect(mismatchTypes).toContain(ReconciliationMismatchType.AMOUNT_MISMATCH);
    expect(mismatchTypes).toContain(ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE);

    const amountMismatch = mismatchCalls.find((call) => call[0].mismatchType === ReconciliationMismatchType.AMOUNT_MISMATCH)?.[0];
    expect(amountMismatch.severity).toBe(ReconciliationSeverity.HIGH);

    const ledgerMismatch = mismatchCalls.find((call) => call[0].mismatchType === ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE)?.[0];
    expect(ledgerMismatch.severity).toBe(ReconciliationSeverity.CRITICAL);
  });

  it('deve manter UNKNOWN quando o PSP ainda nao tiver estado conclusivo', async () => {
    const instruction = {
      id: 'pi-3',
      partnerId: 'partner-1',
      transactionId: 'trx-3',
      type: PaymentInstructionType.DEPOSIT,
      status: PaymentInstructionStatus.UNKNOWN,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: 'unknown-ref',
      idempotencyKey: 'idem-3',
      failureCode: 'PROVIDER_DISPATCH_UNKNOWN',
      failureMessage: 'estado ainda indefinido',
      createdAt: new Date('2026-04-26T10:00:00.000Z'),
      updatedAt: new Date('2026-04-26T10:00:00.000Z'),
      transaction: {
        status: EscrowStatus.PENDING_DEPOSIT,
      },
    };

    const prisma = {
      partner: {
        findUnique: jest.fn(async () => ({
          id: 'partner-1',
          code: 'partner-1',
          name: 'Partner 1',
          status: PartnerStatus.ACTIVE,
          defaultProviderCode: 'SANDBOX_PSP',
        })),
      },
      paymentInstruction: {
        findMany: jest.fn(async () => [instruction]),
      },
    };

    const repository = {
      createRun: jest.fn(async () => ({ id: 'run-3' })),
      completeRun: jest.fn(async () => ({})),
      failRun: jest.fn(async () => ({})),
      findRunById: jest.fn(async () => ({ id: 'run-3', items: [] })),
      createItem: jest.fn(async () => ({})),
      listLedgerEntriesByTransaction: jest.fn(async () => [{ direction: 'DEBIT', amountMinor: 1000n }]),
      findUnknownInstructions: jest.fn(async () => []),
      listRuns: jest.fn(),
      listItems: jest.fn(),
      resolveItem: jest.fn(),
      claimReconciliationBatch: jest.fn().mockResolvedValue([]),
    };

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'UNKNOWN',
        reason: 'Estado indefinido no PSP.',
      })),
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn(() => undefined),
    };

    const service = new ReconciliationService(
      prisma as never,
      repository as never,
      paymentOrchestrator as never,
      escrowService as never,
      configService as never,
      {} as never,
    );

    await service.runManual({
      partnerId: 'partner-1',
      providerCode: 'SANDBOX_PSP',
      businessDate: new Date('2026-04-26T00:00:00.000Z'),
    });

    const mismatchCalls = (repository.createItem as jest.Mock).mock.calls;
    expect(
      mismatchCalls.some((call) => call[0].mismatchType === ReconciliationMismatchType.UNKNOWN_PAYMENT_INSTRUCTION),
    ).toBe(true);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(0);
  });

  it('deve agrupar instructions UNKNOWN antigas por parceiro e provider na reconciliacao batch', async () => {
    const oldDate = new Date('2026-04-25T10:00:00.000Z');
    const instructions = [
      {
        id: 'pi-10',
        partnerId: 'partner-1',
        transactionId: 'trx-10',
        type: PaymentInstructionType.DEPOSIT,
        status: PaymentInstructionStatus.UNKNOWN,
        amountMinor: 1000n,
        currency: 'AOA',
        providerCode: 'SANDBOX_PSP',
        providerReference: 'prov-10',
        idempotencyKey: 'idem-10',
        failureCode: 'PROVIDER_DISPATCH_UNKNOWN',
        failureMessage: 'indefinido',
        createdAt: oldDate,
        updatedAt: oldDate,
        transaction: {
          status: EscrowStatus.PENDING_DEPOSIT,
        },
      },
      {
        id: 'pi-11',
        partnerId: 'partner-1',
        transactionId: 'trx-11',
        type: PaymentInstructionType.DEPOSIT,
        status: PaymentInstructionStatus.UNKNOWN,
        amountMinor: 1500n,
        currency: 'AOA',
        providerCode: 'SANDBOX_PSP',
        providerReference: 'prov-11',
        idempotencyKey: 'idem-11',
        failureCode: 'PROVIDER_DISPATCH_UNKNOWN',
        failureMessage: 'indefinido',
        createdAt: oldDate,
        updatedAt: oldDate,
        transaction: {
          status: EscrowStatus.PENDING_DEPOSIT,
        },
      },
    ];

    const prisma = {
      partner: {
        findUnique: jest.fn(async () => ({
          id: 'partner-1',
          code: 'partner-1',
          name: 'Partner 1',
          status: PartnerStatus.ACTIVE,
          defaultProviderCode: 'SANDBOX_PSP',
        })),
      },
      paymentInstruction: {
        findMany: jest.fn(async () => instructions),
      },
    };

    const repository = {
      createRun: jest.fn(async () => ({ id: 'run-batch' })),
      completeRun: jest.fn(async () => ({})),
      failRun: jest.fn(async () => ({})),
      findRunById: jest.fn(async () => ({ id: 'run-batch', items: [] })),
      createItem: jest.fn(async () => ({})),
      listLedgerEntriesByTransaction: jest.fn(async () => [{ direction: 'DEBIT', amountMinor: 1000n }]),
      findUnknownInstructions: jest.fn(async () => instructions),
      listRuns: jest.fn(),
      listItems: jest.fn(),
      resolveItem: jest.fn(),
      claimReconciliationBatch: jest.fn().mockResolvedValue(instructions),
      releaseLock: jest.fn().mockResolvedValue(undefined),
    };

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'UNKNOWN',
      })),
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'RECONCILIATION_UNKNOWN_MIN_AGE_SECONDS') return '1';
        if (key === 'RECONCILIATION_UNKNOWN_BATCH_SIZE') return '10';
        return undefined;
      }),
    };

    const service = new ReconciliationService(
      prisma as never,
      repository as never,
      paymentOrchestrator as never,
      escrowService as never,
      configService as never,
      repository as never,
    );

    const result = await service.reconcileUnknownInstructionsBatch();

    expect(result.runs).toBe(1);
    expect(result.scannedInstructions).toBe(2);
    expect((repository.createRun as jest.Mock).mock.calls.length).toBe(1);
  });
});
