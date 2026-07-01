import { AuditActorType, EscrowStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EscrowTransitionService } from './escrow-transition.service';
import { EscrowProviderResolutionService } from './escrow-provider-resolution.service';
import { PaymentInstructionOrchestrator } from './payment-instruction-orchestrator.service';

describe('PaymentInstructionOrchestrator - Fix 3: Replay Self-Healing', () => {
  const partnerA: CurrentPartner = {
    id: 'partner-a',
    code: 'partner-a',
    name: 'Partner A',
    status: PartnerStatus.ACTIVE,
    apiKeyScopes: ['*'],
  };

  type EscrowRow = {
    id: string;
    partnerId: string;
    status: EscrowStatus;
    version: number;
    amountMinor: bigint;
    currency: string;
    metadata: Record<string, unknown> | null;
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
  };

  const makeStore = () => {
    const escrows: EscrowRow[] = [];
    const instructions: InstructionRow[] = [];

    return {
      escrows,
      instructions,
      addEscrow(e: Partial<EscrowRow> = {}) {
        escrows.push({
          id: e.id ?? 'escrow-1',
          partnerId: partnerA.id,
          status: e.status ?? EscrowStatus.PENDING_DEPOSIT,
          version: e.version ?? 1,
          amountMinor: 1000n,
          currency: 'AOA',
          metadata: e.metadata ?? { providerCode: 'SANDBOX_PSP' },
        });
      },
      addInstruction(i: Partial<InstructionRow> = {}) {
        instructions.push({
          id: i.id ?? 'instruction-1',
          partnerId: partnerA.id,
          transactionId: i.transactionId ?? 'escrow-1',
          type: i.type ?? PaymentInstructionType.DEPOSIT,
          status: i.status ?? PaymentInstructionStatus.SUCCEEDED,
          amountMinor: i.amountMinor ?? 1000n,
          currency: i.currency ?? 'AOA',
          providerCode: i.providerCode ?? 'SANDBOX_PSP',
          providerReference: i.providerReference ?? null,
        });
      },
    };
  };

  const makeTx = (store: ReturnType<typeof makeStore>) => ({
    escrowTransaction: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        store.escrows.find((e) => (where.id ? e.id === where.id : true) && (where.partnerId ? e.partnerId === where.partnerId : true)) ?? null),
      findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.escrows.find((e) => e.id === where.id);
        if (!row) throw new Error('Not found');
        return { ...row };
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = store.escrows.find((e) => {
          if (where.id && e.id !== where.id) return false;
          if (where.status && e.status !== where.status) return false;
          if (where.version !== undefined && e.version !== where.version) return false;
          return true;
        });
        if (!row) return { count: 0 };
        if (data.status !== undefined) row.status = data.status as EscrowStatus;
        row.version += 1;
        return { count: 1 };
      }),
      update: jest.fn(async ({ data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = store.escrows.find((e) => e.id === 'escrow-1');
        if (row && data.metadata !== undefined) row.metadata = data.metadata as Record<string, unknown> | null;
        return row;
      }),
    },
    paymentInstruction: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const row = store.instructions.find((i) => {
          if (where.id && i.id !== where.id) return false;
          if (where.partnerId && i.partnerId !== where.partnerId) return false;
          if (where.transactionId && i.transactionId !== where.transactionId) return false;
          return true;
        });
        if (!row) return null;
        const escrow = store.escrows.find((e) => e.id === row.transactionId);
        return { ...row, transaction: escrow ? { ...escrow } : null };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = store.instructions.find((i) => i.id === where.id);
        if (row) {
          if (data.status !== undefined) row.status = data.status as PaymentInstructionStatus;
          if (data.providerReference !== undefined) row.providerReference = data.providerReference as string | null;
        }
        return row;
      }),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    outboxEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
    auditLog: {
      create: jest.fn(),
    },
  });

  const setup = () => {
    const store = makeStore();
    const tx = makeTx(store);

    const escrowTransitionService = {
      ensureFinancialPendingStatusBeforeFinalization: jest.fn(),
      moveEscrowToFailureStatusIfNeeded: jest.fn(),
      transitionStatusWithinTransaction: jest.fn(async (_tx: unknown, input: { toStatus: EscrowStatus }) => {
        const row = store.escrows.find((e) => e.id === 'escrow-1');
        if (row) {
          row.status = input.toStatus;
          row.version += 1;
        }
        return row;
      }),
      resolveTransitionActorForSource: jest.fn(() => ({ actorType: AuditActorType.WEBHOOK, actorId: 'psp' })),
    } as unknown as EscrowTransitionService;

    const prisma = {
      $transaction: jest.fn(async (cb: (txArg: ReturnType<typeof makeTx>) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const escrowProviderResolutionService = {
      resolveReleaseProviderCodeInTransaction: jest.fn(async () => 'SANDBOX_PSP'),
      extractProviderCodeFromTransactionMetadata: jest.fn(() => 'SANDBOX_PSP'),
    } as unknown as EscrowProviderResolutionService;

    const orchestrator = new PaymentInstructionOrchestrator(prisma, escrowTransitionService, escrowProviderResolutionService);

    return { orchestrator, store, escrowTransitionService, tx };
  };

  const defaultInput = {
    partner: partnerA,
    transactionId: 'escrow-1',
    paymentInstructionId: 'instruction-1',
    providerCode: 'SANDBOX_PSP',
    amountMinor: 1000n,
    currency: 'AOA',
    context: {},
    actorType: AuditActorType.WEBHOOK,
    actorId: 'psp',
    source: 'PSP_WEBHOOK' as const,
  };

  it('DEPOSIT SUCCEEDED + Escrow != FUNDS_SECURED -> corrige escrow automaticamente', async () => {
    const { orchestrator, store, escrowTransitionService, tx } = setup();
    store.addEscrow({ status: EscrowStatus.PENDING_DEPOSIT });
    store.addInstruction({ type: PaymentInstructionType.DEPOSIT, status: PaymentInstructionStatus.PROCESSING });

    await orchestrator.applyPaymentInstructionResultWithinTransaction(tx as unknown as Parameters<typeof orchestrator.applyPaymentInstructionResultWithinTransaction>[0], {
      ...defaultInput,
      instructionType: PaymentInstructionType.DEPOSIT,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
    });

    expect(escrowTransitionService.ensureFinancialPendingStatusBeforeFinalization).toHaveBeenCalled();
    expect(escrowTransitionService.transitionStatusWithinTransaction).toHaveBeenCalled();
    const call = (escrowTransitionService.transitionStatusWithinTransaction as jest.Mock).mock.calls[0][1] as { toStatus: EscrowStatus };
    expect(call.toStatus).toBe(EscrowStatus.FUNDS_SECURED);
  });

  it('RELEASE SUCCEEDED + Escrow != COMPLETED -> corrige escrow automaticamente', async () => {
    const { orchestrator, store, escrowTransitionService, tx } = setup();
    store.addEscrow({ status: EscrowStatus.RELEASE_PENDING });
    store.addInstruction({ type: PaymentInstructionType.RELEASE, status: PaymentInstructionStatus.PROCESSING });

    await orchestrator.applyPaymentInstructionResultWithinTransaction(tx as unknown as Parameters<typeof orchestrator.applyPaymentInstructionResultWithinTransaction>[0], {
      ...defaultInput,
      instructionType: PaymentInstructionType.RELEASE,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
    });

    expect(escrowTransitionService.transitionStatusWithinTransaction).toHaveBeenCalled();
    const call = (escrowTransitionService.transitionStatusWithinTransaction as jest.Mock).mock.calls[0][1] as { toStatus: EscrowStatus };
    expect(call.toStatus).toBe(EscrowStatus.COMPLETED);
  });

  it('REFUND SUCCEEDED + Escrow != REFUNDED -> corrige escrow automaticamente', async () => {
    const { orchestrator, store, escrowTransitionService, tx } = setup();
    store.addEscrow({ status: EscrowStatus.REFUND_PENDING });
    store.addInstruction({ type: PaymentInstructionType.REFUND, status: PaymentInstructionStatus.PROCESSING });

    await orchestrator.applyPaymentInstructionResultWithinTransaction(tx as unknown as Parameters<typeof orchestrator.applyPaymentInstructionResultWithinTransaction>[0], {
      ...defaultInput,
      instructionType: PaymentInstructionType.REFUND,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
    });

    expect(escrowTransitionService.transitionStatusWithinTransaction).toHaveBeenCalled();
    const call = (escrowTransitionService.transitionStatusWithinTransaction as jest.Mock).mock.calls[0][1] as { toStatus: EscrowStatus };
    expect(call.toStatus).toBe(EscrowStatus.REFUNDED);
  });

  it('DEPOSIT SUCCEEDED + Escrow ja FUNDS_SECURED -> nao faz transicao extra', async () => {
    const { orchestrator, store, escrowTransitionService, tx } = setup();
    store.addEscrow({ status: EscrowStatus.FUNDS_SECURED });
    store.addInstruction({ type: PaymentInstructionType.DEPOSIT, status: PaymentInstructionStatus.PROCESSING });

    const result = await orchestrator.applyPaymentInstructionResultWithinTransaction(tx as unknown as Parameters<typeof orchestrator.applyPaymentInstructionResultWithinTransaction>[0], {
      ...defaultInput,
      instructionType: PaymentInstructionType.DEPOSIT,
      providerStatus: PaymentInstructionStatus.SUCCEEDED,
    });

    expect(result).toBeDefined();
    expect(escrowTransitionService.transitionStatusWithinTransaction).not.toHaveBeenCalled();
  });
});
