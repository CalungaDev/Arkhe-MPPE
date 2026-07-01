import { ConflictException } from '@nestjs/common';
import {
  AuditAction,
  AuditActorType,
  EscrowStatus,
  OutboxEventStatus,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
} from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { EscrowTransitionService } from './escrow-transition.service';
import { PrismaService } from '../../../../prisma/prisma.service';
import { LedgerPostingService } from './ledger-posting.service';
import { EscrowProviderResolutionService } from './escrow-provider-resolution.service';

describe('EscrowTransitionService', () => {
  const partnerA: CurrentPartner = {
    id: 'partner-a',
    code: 'partner-a',
    name: 'Partner A',
    status: PartnerStatus.ACTIVE,
    apiKeyScopes: ['*'],
  };

  type Row = {
    id: string;
    partnerId: string;
    status: EscrowStatus;
    version: number;
    amountMinor: bigint;
    currency: string;
    metadata: Record<string, unknown> | null;
  };

  type InstRow = {
    id: string;
    partnerId: string;
    transactionId: string;
    type: PaymentInstructionType;
    status: PaymentInstructionStatus;
    amountMinor: bigint;
    currency: string;
    providerCode: string;
  };

  type Store = {
    escrows: Row[];
    instructions: InstRow[];
    outbox: Record<string, unknown>[];
    audit: Record<string, unknown>[];
  };

  const makeStore = (): Store => ({
    escrows: [],
    instructions: [],
    outbox: [],
    audit: [],
  });

  const makeTx = (store: Store) => ({
    escrowTransaction: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (store.escrows.find((row) => {
          if (where.id && row.id !== where.id) return false;
          if (where.partnerId && row.partnerId !== where.partnerId) return false;
          return true;
        }) ?? null) as Row | null;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.escrows.find((c) => c.id === where.id);
        if (!row) throw new Error('Not found');
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = store.escrows.find((c) => {
          if (where.id && c.id !== where.id) return false;
          if (where.partnerId && c.partnerId !== where.partnerId) return false;
          if (where.status && c.status !== where.status) return false;
          if (where.version && c.version !== where.version) return false;
          return true;
        });
        if (!row) return { count: 0 };
        row.status = (data.status as EscrowStatus) ?? row.status;
        row.version += 1;
        if (data.metadata !== undefined) {
          row.metadata = data.metadata as Record<string, unknown> | null;
        }
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = store.escrows.find((c) => c.id === where.id);
        if (!row) throw new Error('Escrow not found');
        if (data.metadata !== undefined) {
          row.metadata = data.metadata as Record<string, unknown> | null;
        }
        return row;
      }),
    },
    paymentInstruction: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (store.instructions.find((row) => {
          if (where.id && row.id !== where.id) return false;
          if (where.partnerId && row.partnerId !== where.partnerId) return false;
          if (where.transactionId && row.transactionId !== where.transactionId) return false;
          if (where.type && row.type !== where.type) return false;
          if (where.status && row.status !== where.status) return false;
          if (where.amountMinor !== undefined && row.amountMinor !== where.amountMinor) return false;
          if (where.currency && row.currency !== where.currency) return false;
          return true;
        }) ?? null) as InstRow | null;
      }),
    },
    outboxEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        store.outbox.push(data);
        return data;
      }),
    },
  });

  const setup = (overrides?: { updateManyResult?: { count: number } }) => {
    const store = makeStore();
    const tx = makeTx(store);
    if (overrides?.updateManyResult !== undefined) {
      tx.escrowTransaction.updateMany = (jest.fn() as jest.Mock).mockResolvedValue(overrides.updateManyResult!);
    }

    const prisma = {
      $transaction: jest.fn(async (cb: (txArg: ReturnType<typeof makeTx>) => Promise<unknown>) => {
        return cb(tx);
      }),
    } as unknown as PrismaService;

    const ledgerPostingService = {
      recordForStatusTransition: jest.fn(),
      extractArkheFeeMinor: jest.fn(() => 0n),
    } as unknown as LedgerPostingService;

    const auditService = {
      recordInTransaction: jest.fn(async (_tx: unknown, input: Record<string, unknown>) => {
        store.audit.push(input);
      }),
    };

    const escrowProviderResolutionService = {
      resolveReleaseProviderCodeInTransaction: jest.fn(async () => 'SANDBOX_PSP'),
      resolveProviderCodeForPartnerInTransaction: jest.fn(async () => 'SANDBOX_PSP'),
      mergeProviderCodeIntoMetadata: jest.fn((m: Record<string, unknown> | undefined, pc: string, s: string) => ({
        ...(m ?? {}),
        providerCode: pc,
        escrowStrategy: s,
      })),
      extractProviderCodeFromTransactionMetadata: jest.fn((m: unknown) => {
        if (m && typeof m === 'object' && !Array.isArray(m)) {
          const obj = m as Record<string, unknown>;
          return typeof obj.providerCode === 'string' ? obj.providerCode : undefined;
        }
        return undefined;
      }),
    } as unknown as EscrowProviderResolutionService;

    return {
      service: new EscrowTransitionService(prisma, ledgerPostingService, auditService as never, escrowProviderResolutionService),
      store,
    };
  };

  const addEscrow = (store: Store, o: Partial<Row> = {}) => {
    store.escrows.push({
      id: o.id ?? 'escrow-1',
      partnerId: partnerA.id,
      status: o.status ?? EscrowStatus.PENDING_DEPOSIT,
      version: o.version ?? 1,
      amountMinor: 1000n,
      currency: 'AOA',
      metadata: o.metadata ?? { providerCode: 'SANDBOX_PSP' },
    });
  };

  const addInstruction = (store: Store, o: Partial<InstRow> = {}) => {
    store.instructions.push({
      id: o.id ?? 'instruction-1',
      partnerId: partnerA.id,
      transactionId: 'escrow-1',
      type: o.type ?? PaymentInstructionType.DEPOSIT,
      status: o.status ?? PaymentInstructionStatus.SUCCEEDED,
      amountMinor: 1000n,
      currency: 'AOA',
      providerCode: 'SANDBOX_PSP',
    });
  };

  describe('State Machine', () => {
    it('deve permitir PENDING_DEPOSIT -> FUNDS_SECURED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.PENDING_DEPOSIT });
      addInstruction(store, { id: 'dep-1', type: PaymentInstructionType.DEPOSIT, status: PaymentInstructionStatus.SUCCEEDED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.FUNDS_SECURED);
      expect(store.escrows[0].version).toBe(2);
    });

    it('deve permitir DELIVERED -> RELEASE_PENDING', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DELIVERED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.RELEASE_PENDING,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_REQUEST_RELEASE', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.RELEASE_PENDING);
    });

    it('deve rejeitar DELIVERED -> COMPLETED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DELIVERED });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.SYSTEM, actorId: 'sys', source: 'SYSTEM_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('deve rejeitar COMPLETED -> REFUNDED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.COMPLETED });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.REFUNDED,
        actorType: AuditActorType.SYSTEM, actorId: 'sys', source: 'SYSTEM_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('deve rejeitar REFUNDED -> COMPLETED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.REFUNDED });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.SYSTEM, actorId: 'sys', source: 'SYSTEM_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('deve rejeitar transicao para o mesmo estado', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.FUNDS_SECURED });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.SYSTEM, actorId: 'sys', source: 'SYSTEM_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('deve permitir DISPUTE -> RELEASE_PENDING', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DISPUTE });
      addInstruction(store);
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.RELEASE_PENDING,
        actorType: AuditActorType.ADMIN, actorId: 'admin', source: 'ADMIN_DISPUTE_RELEASE', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.RELEASE_PENDING);
    });

    it('deve permitir DISPUTE -> REFUND_PENDING', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DISPUTE });
      addInstruction(store);
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.REFUND_PENDING,
        actorType: AuditActorType.ADMIN, actorId: 'admin', source: 'ADMIN_DISPUTE_REFUND', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.REFUND_PENDING);
    });
  });

  describe('Actor Guards', () => {
    it('PARTNER nao pode confirmar FUNDS_SECURED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.PENDING_DEPOSIT });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('PARTNER nao pode confirmar COMPLETED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.RELEASE_PENDING });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('PARTNER pode transitar para DISPATCHED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.FUNDS_SECURED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.DISPATCHED);
    });

    it('PARTNER pode transitar para DELIVERED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DISPATCHED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.DELIVERED);
    });

    it('PARTNER pode abrir DISPUTE', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DELIVERED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.DISPUTE,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.DISPUTE);
    });

    it('PSP_WEBHOOK pode confirmar COMPLETED com RELEASE SUCCEEDED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.RELEASE_PENDING });
      addInstruction(store, { id: 'rel-1', type: PaymentInstructionType.RELEASE, status: PaymentInstructionStatus.SUCCEEDED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.COMPLETED);
    });

    it('PAYMENT_RECONCILIATION pode confirmar REFUNDED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.REFUND_PENDING });
      addInstruction(store, { id: 'ref-1', type: PaymentInstructionType.REFUND, status: PaymentInstructionStatus.SUCCEEDED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.REFUNDED,
        actorType: AuditActorType.SYSTEM, actorId: 'recon', source: 'PAYMENT_RECONCILIATION', context: {},
      });
      expect(store.escrows[0].status).toBe(EscrowStatus.REFUNDED);
    });
  });

  describe('Optimistic Locking', () => {
    it('deve rejeitar atualizacao com versao desatualizada', async () => {
      const { service, store } = setup({ updateManyResult: { count: 0 } });
      addEscrow(store, { status: EscrowStatus.FUNDS_SECURED, version: 2 });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      })).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('Audit', () => {
    it('deve criar registo de auditoria na transicao', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.PENDING_DEPOSIT });
      addInstruction(store, { id: 'dep-2', type: PaymentInstructionType.DEPOSIT, status: PaymentInstructionStatus.SUCCEEDED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK',
        reason: 'Deposito confirmado.', context: { requestId: 'req-1' },
      });
      expect(store.audit).toHaveLength(1);
      expect(store.audit[0]).toMatchObject({
        partnerId: partnerA.id, transactionId: 'escrow-1',
        action: AuditAction.STATUS_CHANGED, fromStatus: EscrowStatus.FUNDS_SECURED,
        toStatus: EscrowStatus.FUNDS_SECURED, actorType: AuditActorType.WEBHOOK,
        actorId: 'psp', reason: 'Deposito confirmado.', requestId: 'req-1',
      });
    });
  });

  describe('Outbox', () => {
    it('deve emitir evento outbox na transicao', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.PENDING_DEPOSIT });
      addInstruction(store, { id: 'dep-3', type: PaymentInstructionType.DEPOSIT, status: PaymentInstructionStatus.SUCCEEDED });
      await service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK', context: {},
      });
      expect(store.outbox).toHaveLength(1);
      expect(store.outbox[0]).toMatchObject({
        partnerId: partnerA.id, transactionId: 'escrow-1',
        aggregateType: 'ESCROW_TRANSACTION', status: OutboxEventStatus.PENDING,
      });
    });
  });

  describe('Financial Confirmation', () => {
    it('COMPLETED exige PaymentInstruction RELEASE SUCCEEDED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.RELEASE_PENDING });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });

    it('REFUNDED exige PaymentInstruction REFUND SUCCEEDED', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.REFUND_PENDING });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.REFUNDED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp', source: 'PSP_WEBHOOK', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });
  });

  describe('Dispute Freeze', () => {
    it('PARTNER bloqueado de transitar escrow em DISPUTE', async () => {
      const { service, store } = setup();
      addEscrow(store, { status: EscrowStatus.DISPUTE });
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'escrow-1', toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });
  });

  describe('Escrow Not Found', () => {
    it('deve lancar erro quando escrow nao existe', async () => {
      const { service } = setup();
      await expect(service.transitionStatus({
        partner: partnerA, transactionId: 'nonexistent', toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER, actorId: partnerA.id, source: 'PARTNER_OPERATION', context: {},
      })).rejects.toBeInstanceOf(DomainError);
    });
  });

  describe('resolveTransitionActorForSource', () => {
    it('SYSTEM_AUTORELEASE -> SYSTEM', () => {
      const { service } = setup();
      expect(service.resolveTransitionActorForSource('SYSTEM_AUTORELEASE', 'p1')).toEqual({
        actorType: AuditActorType.SYSTEM, actorId: 'system',
      });
    });

    it('PSP_WEBHOOK -> WEBHOOK', () => {
      const { service } = setup();
      expect(service.resolveTransitionActorForSource('PSP_WEBHOOK', 'p1')).toEqual({
        actorType: AuditActorType.WEBHOOK, actorId: 'PSP_WEBHOOK',
      });
    });

    it('PARTNER_REQUEST_RELEASE -> PARTNER', () => {
      const { service } = setup();
      expect(service.resolveTransitionActorForSource('PARTNER_REQUEST_RELEASE', 'partner-1')).toEqual({
        actorType: AuditActorType.PARTNER, actorId: 'partner-1',
      });
    });

    it('ADMIN_DISPUTE_REFUND -> ADMIN', () => {
      const { service } = setup();
      expect(service.resolveTransitionActorForSource('ADMIN_DISPUTE_REFUND', 'p1')).toEqual({
        actorType: AuditActorType.ADMIN, actorId: 'admin',
      });
    });

    it('PAYMENT_RECONCILIATION -> SYSTEM', () => {
      const { service } = setup();
      expect(service.resolveTransitionActorForSource('PAYMENT_RECONCILIATION', 'p1')).toEqual({
        actorType: AuditActorType.SYSTEM, actorId: 'payment-reconciliation',
      });
    });
  });
});