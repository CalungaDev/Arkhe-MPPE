import { ConflictException } from '@nestjs/common';
import {
  AuditAction,
  AuditActorType,
  EscrowStatus,
  LedgerAccountType,
  LedgerDirection,
  OutboxEventStatus,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
} from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { DepositConfirmationUseCase } from './use-cases/deposit-confirmation.use-case';
import { DisputeUseCase } from './use-cases/dispute.use-case';
import { EscrowService } from './escrow.service';
import { EscrowProviderResolutionService } from './services/escrow-provider-resolution.service';
import { EscrowTransitionService } from './services/escrow-transition.service';
import { LedgerPostingService } from './services/ledger-posting.service';
import { PaymentInstructionOrchestrator } from './services/payment-instruction-orchestrator.service';
import { RefundPaymentUseCase } from './use-cases/refund-payment.use-case';
import { ReleasePaymentUseCase } from './use-cases/release-payment.use-case';

type EscrowRow = {
  id: string;
  partnerId: string;
  externalReference: string | null;
  idempotencyKey: string;
  requestHash: string;
  amountMinor: bigint;
  currency: string;
  status: EscrowStatus;
  version: number;
  buyerReference: string;
  sellerReference: string;
  description: string | null;
  metadata: Record<string, unknown> | null;
  expiresAt: Date | null;
  fundsSecuredAt: Date | null;
  dispatchedAt: Date | null;
  deliveredAt: Date | null;
  completedAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type InstructionRow = {
  id: string;
  partnerId: string;
  transactionId: string;
  type: PaymentInstructionType;
  status: PaymentInstructionStatus;
  amountMinor: bigint;
  currency: string;
  providerCode: string;
  providerReference: string | null;
  idempotencyKey: string;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type OutboxRow = {
  id: string;
  partnerId: string;
  transactionId: string | null;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  lastError: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type AuditRow = {
  id: string;
  partnerId: string;
  transactionId: string | null;
  action: AuditAction;
  fromStatus: EscrowStatus | null;
  toStatus: EscrowStatus | null;
  actorType: AuditActorType;
  actorId: string | null;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  previousHash: string | null;
  currentHash: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
};

type LedgerRow = {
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

type Store = {
  escrows: EscrowRow[];
  instructions: InstructionRow[];
  outbox: OutboxRow[];
  audit: AuditRow[];
  ledger: LedgerRow[];
};

describe('EscrowService Integration and Concurrency', () => {
  const partnerA: CurrentPartner = {
    id: 'partner-a',
    code: 'partner-a',
    name: 'Partner A',
    status: PartnerStatus.ACTIVE,
    apiKeyScopes: ['*'],
  };

  const createDto = {
    externalReference: 'ORDER-1',
    amountMinor: '1000',
    currency: 'AOA',
    buyerReference: 'buyer-1',
    sellerReference: 'seller-1',
    description: 'Compra',
    metadata: { category: 'test' },
  };

  const buildHarness = (options?: { snapshotTransactions?: boolean; failDepositInstruction?: boolean }) => {
    const store: Store = {
      escrows: [],
      instructions: [],
      outbox: [],
      audit: [],
      ledger: [],
    };

    let escrowSeq = 1;
    let instructionSeq = 1;
    let outboxSeq = 1;
    let auditSeq = 1;
    let ledgerSeq = 1;

    const createTx = (target: Store) => ({
      partner: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id !== partnerA.id) {
            return null;
          }

          return {
            id: partnerA.id,
            defaultProviderCode: 'SANDBOX_PSP',
          };
        }),
      },
      partnerPaymentProvider: {
        findMany: jest.fn(async () => [
          {
            providerCode: 'SANDBOX_PSP',
          },
        ]),
      },
      escrowTransaction: {
        findUnique: jest.fn(async ({ where }: { where: { partner_idempotency_unique: { partnerId: string; idempotencyKey: string } } }) => {
          const key = where.partner_idempotency_unique;
          return target.escrows.find((row) => row.partnerId === key.partnerId && row.idempotencyKey === key.idempotencyKey) ?? null;
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: EscrowRow = {
            id: `escrow-${escrowSeq++}`,
            partnerId: String(data.partnerId),
            externalReference: (data.externalReference as string | null | undefined) ?? null,
            idempotencyKey: String(data.idempotencyKey),
            requestHash: String(data.requestHash),
            amountMinor: BigInt(data.amountMinor as bigint),
            currency: String(data.currency),
            status: data.status as EscrowStatus,
            version: 1,
            buyerReference: String(data.buyerReference),
            sellerReference: String(data.sellerReference),
            description: (data.description as string | null | undefined) ?? null,
            metadata: (data.metadata as Record<string, unknown> | undefined) ?? null,
            expiresAt: (data.expiresAt as Date | undefined) ?? null,
            fundsSecuredAt: null,
            dispatchedAt: null,
            deliveredAt: null,
            completedAt: null,
            refundedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          target.escrows.push(created);
          return created;
        }),
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return (
            target.escrows.find((row) => {
              if (where.id && row.id !== where.id) {
                return false;
              }
              if (where.partnerId && row.partnerId !== where.partnerId) {
                return false;
              }
              if (where.status && row.status !== where.status) {
                return false;
              }
              if (where.version && row.version !== where.version) {
                return false;
              }
              return true;
            }) ?? null
          );
        }),
        updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
          await new Promise((resolve) => setTimeout(resolve, 0));
          const row = target.escrows.find((candidate) => {
            if (where.id && candidate.id !== where.id) {
              return false;
            }
            if (where.partnerId && candidate.partnerId !== where.partnerId) {
              return false;
            }
            if (where.status && candidate.status !== where.status) {
              return false;
            }
            if (where.version && candidate.version !== where.version) {
              return false;
            }
            return true;
          });

          if (!row) {
            return { count: 0 };
          }

          row.status = data.status as EscrowStatus;
          row.version += 1;
          row.updatedAt = new Date();
          if (data.fundsSecuredAt) {
            row.fundsSecuredAt = data.fundsSecuredAt as Date;
          }
          if (data.dispatchedAt) {
            row.dispatchedAt = data.dispatchedAt as Date;
          }
          if (data.deliveredAt) {
            row.deliveredAt = data.deliveredAt as Date;
          }
          if (data.completedAt) {
            row.completedAt = data.completedAt as Date;
          }
          if (data.refundedAt) {
            row.refundedAt = data.refundedAt as Date;
          }

          return { count: 1 };
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = target.escrows.find((candidate) => candidate.id === where.id);
          if (!row) {
            throw new Error('Escrow nao encontrado');
          }

          if ('metadata' in data) {
            row.metadata = (data.metadata as Record<string, unknown> | null | undefined) ?? null;
          }
          row.updatedAt = new Date();
          return row;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
          const row = target.escrows.find((candidate) => candidate.id === where.id);
          if (!row) {
            throw new Error('Escrow nao encontrado');
          }
          return row;
        }),
      },
      paymentInstruction: {
        findFirst: jest.fn(async ({ where, include }: { where: Record<string, unknown>; include?: { transaction: true } }) => {
          const found = target.instructions.find((row) => {
            if (where.id && row.id !== where.id) {
              return false;
            }
            if (where.partnerId && row.partnerId !== where.partnerId) {
              return false;
            }
            if (where.transactionId && row.transactionId !== where.transactionId) {
              return false;
            }
            if (where.providerCode && row.providerCode !== where.providerCode) {
              return false;
            }
            if (where.idempotencyKey && row.idempotencyKey !== where.idempotencyKey) {
              return false;
            }
            if (where.type && row.type !== where.type) {
              return false;
            }
            if (where.status && typeof where.status === 'object' && where.status !== null && 'in' in where.status) {
              const acceptable = (where.status as { in: PaymentInstructionStatus[] }).in;
              if (!acceptable.includes(row.status)) {
                return false;
              }
            } else if (where.status && row.status !== where.status) {
              return false;
            }
            return true;
          });

          if (!found) {
            return null;
          }

          if (!include?.transaction) {
            return found;
          }

          const transaction = target.escrows.find((row) => row.id === found.transactionId);
          return {
            ...found,
            transaction,
          };
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: InstructionRow = {
            id: `instruction-${instructionSeq++}`,
            partnerId: String(data.partnerId),
            transactionId: String(data.transactionId),
            type: data.type as PaymentInstructionType,
            status: (data.status as PaymentInstructionStatus | undefined) ?? PaymentInstructionStatus.PENDING,
            amountMinor: BigInt(data.amountMinor as bigint),
            currency: String(data.currency),
            providerCode: String(data.providerCode),
            providerReference: (data.providerReference as string | undefined) ?? null,
            idempotencyKey: String(data.idempotencyKey),
            failureCode: (data.failureCode as string | undefined) ?? null,
            failureMessage: (data.failureMessage as string | undefined) ?? null,
            createdAt: now,
            updatedAt: now,
          };
          target.instructions.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = target.instructions.find((candidate) => candidate.id === where.id);
          if (!row) {
            throw new Error('Instrucao nao encontrada');
          }
          if (data.status) {
            row.status = data.status as PaymentInstructionStatus;
          }
          if ('providerReference' in data) {
            row.providerReference = (data.providerReference as string | null | undefined) ?? null;
          }
          if ('failureCode' in data) {
            row.failureCode = (data.failureCode as string | null | undefined) ?? null;
          }
          if ('failureMessage' in data) {
            row.failureMessage = (data.failureMessage as string | null | undefined) ?? null;
          }
          row.updatedAt = new Date();
          return row;
        }),
      },
      outboxEvent: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: OutboxRow = {
            id: `outbox-${outboxSeq++}`,
            partnerId: String(data.partnerId),
            transactionId: (data.transactionId as string | undefined) ?? null,
            aggregateType: String(data.aggregateType),
            aggregateId: String(data.aggregateId),
            eventType: String(data.eventType),
            payload: (data.payload as Record<string, unknown>) ?? {},
            status: (data.status as OutboxEventStatus | undefined) ?? OutboxEventStatus.PENDING,
            attempts: 0,
            maxAttempts: 10,
            nextAttemptAt: null,
            lockedAt: null,
            lockedBy: null,
            lastError: null,
            publishedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          target.outbox.push(created);
          return created;
        }),
      },
      auditLog: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created: AuditRow = {
            id: `audit-${auditSeq++}`,
            partnerId: String(data.partnerId),
            transactionId: (data.transactionId as string | undefined) ?? null,
            action: data.action as AuditAction,
            fromStatus: (data.fromStatus as EscrowStatus | undefined) ?? null,
            toStatus: (data.toStatus as EscrowStatus | undefined) ?? null,
            actorType: data.actorType as AuditActorType,
            actorId: (data.actorId as string | undefined) ?? null,
            reason: (data.reason as string | undefined) ?? null,
            ipAddress: (data.ipAddress as string | undefined) ?? null,
            userAgent: (data.userAgent as string | undefined) ?? null,
            requestId: (data.requestId as string | undefined) ?? null,
            previousHash: (data.previousHash as string | undefined) ?? null,
            currentHash: (data.currentHash as string | undefined) ?? `hash-${auditSeq}`,
            metadata: (data.metadata as Record<string, unknown> | undefined) ?? null,
            createdAt: (data.createdAt as Date | undefined) ?? new Date(),
          };
          target.audit.push(created);
          return created;
        }),
      },
    });

    const prisma = {
      escrowTransaction: {
        findUnique: jest.fn(async ({ where }: { where: { partner_idempotency_unique: { partnerId: string; idempotencyKey: string } } }) => {
          const key = where.partner_idempotency_unique;
          return store.escrows.find((row) => row.partnerId === key.partnerId && row.idempotencyKey === key.idempotencyKey) ?? null;
        }),
      },
      $transaction: jest.fn(async (cb: (tx: ReturnType<typeof createTx>) => Promise<unknown>) => {
        if (options?.snapshotTransactions) {
          const snapshot = structuredClone(store);
          const tx = createTx(snapshot);
          const result = await cb(tx);
          store.escrows = snapshot.escrows;
          store.instructions = snapshot.instructions;
          store.outbox = snapshot.outbox;
          store.audit = snapshot.audit;
          return result;
        }

        const tx = createTx(store);
        return cb(tx);
      }),
    };

    const auditService = {
      recordInTransaction: jest.fn(async (tx: ReturnType<typeof createTx>, input: Record<string, unknown>) =>
        tx.auditLog.create({
          data: {
            ...input,
            previousHash: null,
            currentHash: `hash-${auditSeq}`,
            createdAt: new Date(),
          },
        }),
      ),
    };

      const ledgerService = {
      recordForStatusTransition: jest.fn(async (_tx: unknown, input: {
        partnerId: string;
        transactionId: string;
        fromStatus: EscrowStatus;
        toStatus: EscrowStatus;
        amountMinor: bigint;
        currency: string;
      }) => {
        if (
          input.toStatus !== EscrowStatus.FUNDS_SECURED &&
          input.toStatus !== EscrowStatus.COMPLETED &&
          input.toStatus !== EscrowStatus.REFUNDED
        ) {
          return;
        }

        const buildEntry = (entryInput: {
          direction: LedgerDirection;
          accountType: LedgerAccountType;
          reference: string;
        }) => {
          store.ledger.push({
            id: `ledger-${ledgerSeq++}`,
            partnerId: input.partnerId,
            transactionId: input.transactionId,
            direction: entryInput.direction,
            accountType: entryInput.accountType,
            amountMinor: input.amountMinor,
            currency: input.currency,
            reference: entryInput.reference,
            ledgerHash: null,
            createdAt: new Date(),
          });
        };

        if (input.toStatus === EscrowStatus.FUNDS_SECURED) {
          buildEntry({
            direction: LedgerDirection.DEBIT,
            accountType: LedgerAccountType.BUYER,
            reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
          });
          buildEntry({
            direction: LedgerDirection.CREDIT,
            accountType: LedgerAccountType.ESCROW_CONTROL,
            reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
          });
          return;
        }

        if (input.toStatus === EscrowStatus.COMPLETED) {
          buildEntry({
            direction: LedgerDirection.DEBIT,
            accountType: LedgerAccountType.ESCROW_CONTROL,
            reference: `STATUS:${input.fromStatus}->${input.toStatus}:SELLER`,
          });
          buildEntry({
            direction: LedgerDirection.CREDIT,
            accountType: LedgerAccountType.SELLER,
            reference: `STATUS:${input.fromStatus}->${input.toStatus}:SELLER`,
          });
          return;
        }

        buildEntry({
          direction: LedgerDirection.DEBIT,
          accountType: LedgerAccountType.ESCROW_CONTROL,
          reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
        });
        buildEntry({
          direction: LedgerDirection.CREDIT,
          accountType: LedgerAccountType.BUYER,
          reference: `STATUS:${input.fromStatus}->${input.toStatus}`,
        });
      }),
    };

    const paymentInstructionService = {
      createDepositInTransaction: jest.fn(async (tx: ReturnType<typeof createTx>, input: Record<string, unknown>) => {
        if (options?.failDepositInstruction) {
          throw new Error('Falha simulada ao criar instrução de deposito.');
        }
        return tx.paymentInstruction.create({
          data: {
            ...input,
            type: PaymentInstructionType.DEPOSIT,
            status: PaymentInstructionStatus.PENDING,
          },
        });
      }),
    };

    const providerResolutionService = new EscrowProviderResolutionService({
      get: jest.fn((providerCode: string) => ({ providerCode })),
    } as never);
    const ledgerPostingService = new LedgerPostingService(ledgerService as never);
    const escrowTransitionService = new EscrowTransitionService(
      prisma as never,
      ledgerPostingService,
      auditService as never,
      providerResolutionService,
    );
    const paymentInstructionOrchestrator = new PaymentInstructionOrchestrator(
      prisma as never,
      escrowTransitionService,
      providerResolutionService,
    );
    const depositConfirmationUseCase = new DepositConfirmationUseCase(
      prisma as never,
      paymentInstructionOrchestrator,
    );
    const releasePaymentUseCase = new ReleasePaymentUseCase(
      prisma as never,
      paymentInstructionOrchestrator,
      escrowTransitionService,
      providerResolutionService,
    );
    const refundPaymentUseCase = new RefundPaymentUseCase(
      prisma as never,
      paymentInstructionOrchestrator,
      escrowTransitionService,
      providerResolutionService,
    );
    const disputeUseCase = new DisputeUseCase(
      prisma as never,
      paymentInstructionOrchestrator,
      escrowTransitionService,
      providerResolutionService,
    );

    const service = new EscrowService(
      prisma as never,
      auditService as never,
      paymentInstructionService as never,
      providerResolutionService,
      ledgerPostingService,
      escrowTransitionService,
      paymentInstructionOrchestrator,
      depositConfirmationUseCase,
      releasePaymentUseCase,
      refundPaymentUseCase,
      disputeUseCase,
    );

    return { service, store };
  };

  it('createEscrow deve criar EscrowTransaction + PaymentInstruction + AuditLog + OutboxEvent', async () => {
    const { service, store } = buildHarness();

    const created = await service.createEscrow(partnerA, createDto, 'idem-escrow-001', {
      ipAddress: '10.10.10.10',
      userAgent: 'jest',
      requestId: 'req-1',
    });

    expect(created.status).toBe(EscrowStatus.PENDING_DEPOSIT);
    expect(store.escrows.length).toBe(1);
    expect(store.instructions.length).toBe(1);
    expect(store.audit.length).toBe(1);
    expect(store.outbox.length).toBe(1);
  });

  it('createEscrow com a mesma Idempotency-Key e mesmo payload deve retornar o mesmo escrow', async () => {
    const { service } = buildHarness();

    const first = await service.createEscrow(partnerA, createDto, 'idem-escrow-002', {});
    const second = await service.createEscrow(partnerA, createDto, 'idem-escrow-002', {});

    expect(second.id).toBe(first.id);
  });

  it('createEscrow com a mesma Idempotency-Key e payload diferente deve retornar 409', async () => {
    const { service } = buildHarness();

    await service.createEscrow(partnerA, createDto, 'idem-escrow-003', {});

    await expect(
      service.createEscrow(
        partnerA,
        {
          ...createDto,
          amountMinor: '2000',
        },
        'idem-escrow-003',
        {},
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('DEPOSIT SUCCEEDED deve mudar escrow para FUNDS_SECURED', async () => {
    const { service, store } = buildHarness();
    const escrow = await service.createEscrow(partnerA, createDto, 'idem-escrow-004', {});
    const instruction = store.instructions[0];

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: escrow.id,
      paymentInstructionId: instruction.id,
      instructionType: PaymentInstructionType.DEPOSIT,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-worker',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe(EscrowStatus.FUNDS_SECURED);
  });

  it('RELEASE SUCCEEDED deve mudar escrow para COMPLETED', async () => {
    const { service, store } = buildHarness();
    const escrow: EscrowRow = {
      id: 'escrow-release',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-release',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.RELEASE_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: null,
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.escrows.push(escrow);
    store.instructions.push({
      id: 'instruction-release',
      partnerId: partnerA.id,
      transactionId: escrow.id,
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'mock',
      providerReference: null,
      idempotencyKey: 'release:1',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: escrow.id,
      paymentInstructionId: 'instruction-release',
      instructionType: PaymentInstructionType.RELEASE,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-worker',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe(EscrowStatus.COMPLETED);
  });

  it('fluxo completo de release deve ir de DELIVERED para RELEASE_PENDING e depois COMPLETED com audit e ledger', async () => {
    const { service, store } = buildHarness();

    store.escrows.push({
      id: 'escrow-release-flow',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-release-flow',
      requestHash: 'hash',
      amountMinor: 2500n,
      currency: 'AOA',
      status: EscrowStatus.DELIVERED,
      version: 1,
      buyerReference: 'buyer',
      sellerReference: 'seller',
      description: null,
      metadata: {
        providerCode: 'SANDBOX_PSP',
      },
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const releaseInstruction = await service.releasePayment({
      partner: partnerA,
      transactionId: 'escrow-release-flow',
      idempotencyKey: 'release-flow-001',
      provider: undefined,
    });

    expect(releaseInstruction.type).toBe(PaymentInstructionType.RELEASE);
    expect(releaseInstruction.status).toBe(PaymentInstructionStatus.PENDING);
    expect(releaseInstruction.providerCode).toBe('SANDBOX_PSP');
    expect(store.escrows[0].status).toBe(EscrowStatus.RELEASE_PENDING);

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: 'escrow-release-flow',
      paymentInstructionId: releaseInstruction.id,
      instructionType: PaymentInstructionType.RELEASE,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
      providerReference: 'prov-release-ok',
      actorType: AuditActorType.SYSTEM,
      actorId: 'outbox-worker',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe(EscrowStatus.COMPLETED);
    expect(
      store.audit.some(
        (entry) => entry.action === AuditAction.STATUS_CHANGED && entry.toStatus === EscrowStatus.RELEASE_PENDING,
      ),
    ).toBe(true);
    expect(
      store.audit.some(
        (entry) => entry.action === AuditAction.STATUS_CHANGED && entry.toStatus === EscrowStatus.COMPLETED,
      ),
    ).toBe(true);
    expect(
      store.ledger.some(
        (entry) =>
          entry.transactionId === 'escrow-release-flow' &&
          entry.accountType === LedgerAccountType.SELLER &&
          entry.direction === LedgerDirection.CREDIT,
      ),
    ).toBe(true);
  });

  it('REFUND SUCCEEDED deve mudar escrow para REFUNDED', async () => {
    const { service, store } = buildHarness();
    const escrow: EscrowRow = {
      id: 'escrow-refund',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-refund',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.REFUND_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: null,
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.escrows.push(escrow);
    store.instructions.push({
      id: 'instruction-refund',
      partnerId: partnerA.id,
      transactionId: escrow.id,
      type: PaymentInstructionType.REFUND,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'mock',
      providerReference: null,
      idempotencyKey: 'refund:1',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: escrow.id,
      paymentInstructionId: 'instruction-refund',
      instructionType: PaymentInstructionType.REFUND,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-worker',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe(EscrowStatus.REFUNDED);
  });

  it('COMPLETED nao pode virar REFUNDED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-completed',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-completed',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.COMPLETED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: null,
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: new Date(),
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.transitionStatus({
        partner: partnerA,
        transactionId: 'escrow-completed',
        toStatus: EscrowStatus.REFUNDED,
        actorType: AuditActorType.SYSTEM,
        actorId: 'system',
        source: 'SYSTEM_OPERATION',
        context: {},
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('REFUNDED nao pode virar COMPLETED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-refunded',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-refunded',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.REFUNDED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: null,
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.transitionStatus({
        partner: partnerA,
        transactionId: 'escrow-refunded',
        toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.SYSTEM,
        actorId: 'system',
        source: 'SYSTEM_OPERATION',
        context: {},
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('dois requests simultaneos tentando completar o mesmo escrow: apenas um deve vencer', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-race',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-race',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.RELEASE_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: null,
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.instructions.push({
      id: 'instruction-race',
      partnerId: partnerA.id,
      transactionId: 'escrow-race',
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.SUCCEEDED,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'mock',
      providerReference: 'ok',
      idempotencyKey: 'release:race',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const run = () =>
      service.transitionStatus({
        partner: partnerA,
        transactionId: 'escrow-race',
        toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.SYSTEM,
        actorId: 'payment-reconciliation',
        source: 'PAYMENT_RECONCILIATION',
        context: {},
      });

    const results = await Promise.allSettled([run(), run()]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(store.escrows[0].status).toBe(EscrowStatus.COMPLETED);
  });

  it('deve fazer rollback de DB quando houver falha simulada no meio da transacao', async () => {
    const { service, store } = buildHarness({
      snapshotTransactions: true,
      failDepositInstruction: true,
    });

    await expect(service.createEscrow(partnerA, createDto, 'idem-rollback-001', {})).rejects.toThrow(
      'Falha simulada ao criar instrução de deposito.',
    );

    expect(store.escrows).toHaveLength(0);
    expect(store.instructions).toHaveLength(0);
    expect(store.audit).toHaveLength(0);
    expect(store.outbox).toHaveLength(0);
  });

  it('PHYSICAL_OTP deve exigir OTP válido para marcar DELIVERED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-otp',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-otp',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.FUNDS_SECURED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: {
        providerCode: 'SANDBOX_PSP',
        escrowStrategy: 'PHYSICAL_OTP',
        deliveryOtpCode: '123456',
        deliveryOtpMaxAttempts: 3,
      },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.transitionStatus({
        partner: partnerA,
        transactionId: 'escrow-otp',
        toStatus: EscrowStatus.DELIVERED,
        deliveryOtp: '000000',
        actorType: AuditActorType.PARTNER,
        actorId: partnerA.id,
        source: 'PARTNER_OPERATION',
        context: {},
      }),
    ).rejects.toBeInstanceOf(DomainError);

    expect((store.escrows[0].metadata as Record<string, unknown>).deliveryOtpAttemptCount).toBe(1);

    const updated = await service.transitionStatus({
      partner: partnerA,
      transactionId: 'escrow-otp',
      toStatus: EscrowStatus.DELIVERED,
      deliveryOtp: '123456',
      actorType: AuditActorType.PARTNER,
      actorId: partnerA.id,
      source: 'PARTNER_OPERATION',
      context: {},
    });

    expect(updated.status).toBe(EscrowStatus.DELIVERED);
  });

  it('SERVICES_MILESTONE deve bloquear release/refund integrais diretos', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-milestone',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-ms',
      requestHash: 'hash',
      amountMinor: 5000n,
      currency: 'AOA',
      status: EscrowStatus.DELIVERED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: {
        providerCode: 'SANDBOX_PSP',
        escrowStrategy: 'SERVICES_MILESTONE',
      },
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.releasePayment({
        partner: partnerA,
        transactionId: 'escrow-milestone',
        idempotencyKey: 'rel-ms-1',
      }),
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      service.refundPayment({
        partner: partnerA,
        transactionId: 'escrow-milestone',
        idempotencyKey: 'ref-ms-1',
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('admin deve conseguir resetar bloqueio de OTP em escrow PHYSICAL_OTP com auditoria', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-otp-lock',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-otp-lock',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.FUNDS_SECURED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: {
        providerCode: 'SANDBOX_PSP',
        escrowStrategy: 'PHYSICAL_OTP',
        deliveryOtpHash: 'x',
        deliveryOtpAttemptCount: 3,
        deliveryOtpLockedAt: new Date().toISOString(),
      },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const updated = await service.resetDeliveryOtpLockByAdmin({
      partnerId: partnerA.id,
      transactionId: 'escrow-otp-lock',
      actorId: 'ops-admin',
      reason: 'Reset apos validacao manual.',
      context: {
        requestId: 'req-reset-otp',
      },
    });

    const metadata = updated.metadata as Record<string, unknown>;
    expect(metadata.deliveryOtpAttemptCount).toBe(0);
    expect(metadata.deliveryOtpLockedAt).toBeUndefined();
    expect(typeof metadata.deliveryOtpLockResetAt).toBe('string');
    expect(metadata.deliveryOtpLockResetBy).toBe('ops-admin');
    expect(
      store.audit.some(
        (entry) =>
          entry.action === AuditAction.STATUS_CHANGED &&
          entry.actorType === AuditActorType.ADMIN &&
          (entry.metadata?.operation as string | undefined) === 'DELIVERY_OTP_LOCK_RESET',
      ),
    ).toBe(true);
  });

  it('PROCESSING nao deve mover o escrow para estado de falha', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-processing',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-processing',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.RELEASE_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: null,
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.instructions.push({
      id: 'instruction-processing',
      partnerId: partnerA.id,
      transactionId: 'escrow-processing',
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'release:processing',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: 'escrow-processing',
      paymentInstructionId: 'instruction-processing',
      instructionType: PaymentInstructionType.RELEASE,
      providerStatus: PaymentInstructionStatus.PROCESSING,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-reconciliation',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe(EscrowStatus.RELEASE_PENDING);
    expect(store.instructions[0].status).toBe(PaymentInstructionStatus.PROCESSING);
  });

  it('DEPOSIT FAILED deve mover o escrow para DEPOSIT_FAILED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-deposit-failed',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-deposit-failed',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.PENDING_DEPOSIT,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.instructions.push({
      id: 'instruction-deposit-failed',
      partnerId: partnerA.id,
      transactionId: 'escrow-deposit-failed',
      type: PaymentInstructionType.DEPOSIT,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'deposit:failed',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: 'escrow-deposit-failed',
      paymentInstructionId: 'instruction-deposit-failed',
      instructionType: PaymentInstructionType.DEPOSIT,
      providerStatus: PaymentInstructionStatus.FAILED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-reconciliation',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe('DEPOSIT_FAILED' as EscrowStatus);
  });

  it('RELEASE FAILED deve mover o escrow para RELEASE_FAILED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-release-failed',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-release-failed',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.RELEASE_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: null,
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.instructions.push({
      id: 'instruction-release-failed',
      partnerId: partnerA.id,
      transactionId: 'escrow-release-failed',
      type: PaymentInstructionType.RELEASE,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'release:failed',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: 'escrow-release-failed',
      paymentInstructionId: 'instruction-release-failed',
      instructionType: PaymentInstructionType.RELEASE,
      providerStatus: PaymentInstructionStatus.FAILED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-reconciliation',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe('RELEASE_FAILED' as EscrowStatus);
  });

  it('REFUND FAILED deve mover o escrow para REFUND_FAILED', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-refund-failed',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-refund-failed',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.REFUND_PENDING,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: null,
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.instructions.push({
      id: 'instruction-refund-failed',
      partnerId: partnerA.id,
      transactionId: 'escrow-refund-failed',
      type: PaymentInstructionType.REFUND,
      status: PaymentInstructionStatus.PENDING,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'refund:failed',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.applyPaymentInstructionResult({
      partner: partnerA,
      transactionId: 'escrow-refund-failed',
      paymentInstructionId: 'instruction-refund-failed',
      instructionType: PaymentInstructionType.REFUND,
      providerStatus: PaymentInstructionStatus.FAILED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'payment-reconciliation',
      source: 'PAYMENT_RECONCILIATION',
      context: {},
    });

    expect(store.escrows[0].status).toBe('REFUND_FAILED' as EscrowStatus);
  });

  it('SYSTEM_AUTORELEASE deve auditar RELEASE_PENDING como SYSTEM', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-system-autorelease',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-system-autorelease',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.DELIVERED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: new Date(),
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.releasePayment({
      partner: partnerA,
      transactionId: 'escrow-system-autorelease',
      idempotencyKey: 'release-system-001',
      source: 'SYSTEM_AUTORELEASE',
    });

    const auditEntry = store.audit.find((entry) => entry.toStatus === EscrowStatus.RELEASE_PENDING);
    expect(auditEntry?.actorType).toBe(AuditActorType.SYSTEM);
    expect(auditEntry?.actorId).toBe('system');
  });

  it('PARTNER request release deve auditar RELEASE_PENDING como PARTNER', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-partner-release',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-partner-release',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.DELIVERED,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: new Date(),
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.releasePayment({
      partner: partnerA,
      transactionId: 'escrow-partner-release',
      idempotencyKey: 'release-partner-001',
    });

    const auditEntry = store.audit.find((entry) => entry.toStatus === EscrowStatus.RELEASE_PENDING);
    expect(auditEntry?.actorType).toBe(AuditActorType.PARTNER);
    expect(auditEntry?.actorId).toBe(partnerA.id);
  });

  it('resolucao administrativa de disputa para REFUND deve auditar como ADMIN', async () => {
    const { service, store } = buildHarness();
    store.escrows.push({
      id: 'escrow-admin-refund',
      partnerId: partnerA.id,
      externalReference: null,
      idempotencyKey: 'idem-admin-refund',
      requestHash: 'hash',
      amountMinor: 1000n,
      currency: 'AOA',
      status: EscrowStatus.DISPUTE,
      version: 1,
      buyerReference: 'b',
      sellerReference: 's',
      description: null,
      metadata: { providerCode: 'SANDBOX_PSP' },
      expiresAt: null,
      fundsSecuredAt: new Date(),
      dispatchedAt: new Date(),
      deliveredAt: new Date(),
      completedAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.resolveDispute({
      partnerId: partnerA.id,
      transactionId: 'escrow-admin-refund',
      resolution: 'REFUND',
      idempotencyKey: 'refund-admin-001',
      actorId: 'ops-admin',
      decisionSummary: 'Evidencias confirmam reembolso.',
      context: {},
    });

    const auditEntry = store.audit.find((entry) => entry.toStatus === EscrowStatus.REFUND_PENDING);
    expect(auditEntry?.actorType).toBe(AuditActorType.ADMIN);
    expect(auditEntry?.actorId).toBe('ops-admin');
  });
});
