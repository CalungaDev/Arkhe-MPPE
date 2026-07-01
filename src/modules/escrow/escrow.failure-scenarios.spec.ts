import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditActorType,
  EscrowStatus,
  InboxEventStatus,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from '@prisma/client';
import { withSerializableRetry } from '../../common/database/with-serializable-retry';
import { CurrentPartner } from '../../common/types/current-partner.type';
import { EscrowTransitionService } from './application/services/escrow-transition.service';
import { LedgerPostingService } from './application/services/ledger-posting.service';
import { EscrowProviderResolutionService } from './application/services/escrow-provider-resolution.service';
import { PaymentInstructionOrchestrator } from './application/services/payment-instruction-orchestrator.service';
import { PrismaService } from '../../prisma/prisma.service';
import { InboxService } from '../webhooks/application/inbox.service';
import { InboxRepository } from '../webhooks/infrastructure/inbox.repository';
import { EscrowService } from './application/escrow.service';
import { WebhookReceiver } from '../webhooks/application/webhook-receiver.service';
import { WebhookSecurityEventRepository } from '../webhooks/infrastructure/webhook-security-event.repository';
import { SecretsProvider } from '../../common/secrets/secrets-provider.interface';

// ---------------------------------------------------------------------------
// Testes de Cenarios de Falha — Arkhe Core
//
// Cada cenario testa um comportamento previsivel do sistema quando condicoes
// adversas ocorrem. Os testes sao independentes e seguem o padrao de mocking
// usado nos restantes testes do modulo escrow e webhooks.
// ---------------------------------------------------------------------------

describe('Escrow — Failure Scenarios', () => {
  // -------------------------------------------------------------------------
  // Helpers reutilizaveis
  // -------------------------------------------------------------------------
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
    const outbox: Array<Record<string, unknown>> = [];

    return {
      escrows,
      instructions,
      outbox,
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
          status: i.status ?? PaymentInstructionStatus.PENDING,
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
        store.escrows.find(
          (e) =>
            (where.id ? e.id === where.id : true) &&
            (where.partnerId ? e.partnerId === where.partnerId : true),
        ) ?? null,
      ),
      findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.escrows.find((e) => e.id === where.id);
        if (!row) throw new Error('Not found');
        return { ...row };
      }),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          const row = store.escrows.find((e) => {
            if (where.id && e.id !== where.id) return false;
            if (where.status && e.status !== where.status) return false;
            if (where.version !== undefined && e.version !== where.version)
              return false;
            return true;
          });
          if (!row) return { count: 0 };
          if (data.status !== undefined)
            row.status = data.status as EscrowStatus;
          row.version += 1;
          return { count: 1 };
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = store.escrows.find((e) => e.id === where.id);
          if (row && data.metadata !== undefined)
            row.metadata = data.metadata as Record<string, unknown> | null;
          return row;
        },
      ),
    },
    paymentInstruction: {
      findFirst: jest.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          const row = store.instructions.find((i) => {
            if (where.id && i.id !== where.id) return false;
            if (where.partnerId && i.partnerId !== where.partnerId) return false;
            if (where.transactionId && i.transactionId !== where.transactionId)
              return false;
            if (where.type && i.type !== where.type) return false;
            return true;
          });
          if (!row) return null;
          const escrow = store.escrows.find((e) => e.id === row.transactionId);
          return row
            ? { ...row, transaction: escrow ? { ...escrow } : null }
            : null;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = store.instructions.find((i) => i.id === where.id);
          if (row) {
            if (data.status !== undefined)
              row.status = data.status as PaymentInstructionStatus;
            if (data.providerReference !== undefined)
              row.providerReference = data.providerReference as string | null;
          }
          return row;
        },
      ),
    },
    outboxEvent: {
      create: jest.fn(
        async ({ data }: { data: Record<string, unknown> }) => {
          store.outbox.push(data);
          return data;
        },
      ),
    },
  });

  // -------------------------------------------------------------------------
  // Cenario 1: Webhook com assinatura HMAC invalida
  // -------------------------------------------------------------------------
  describe('Cenario 1 — Webhook com assinatura HMAC invalida', () => {
    const partnerId = '0f8fad5b-d9cb-469f-a165-70867728950e';

    function buildReceiver() {
      const prisma = {
        paymentInstruction: {
          findFirst: jest.fn(async () => ({
            id: 'instruction-1',
            partnerId,
            transactionId: 'trx-1',
            type: PaymentInstructionType.DEPOSIT,
            providerCode: 'AKI',
            amountMinor: 1000n,
            currency: 'AOA',
            providerReference: null,
            transaction: { id: 'trx-1' },
          })),
        },
        $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            partner: {
              findFirst: jest.fn(async () => ({
                id: partnerId,
                code: 'partner-1',
                name: 'Partner 1',
                status: PartnerStatus.ACTIVE,
              })),
            },
            inboxEvent: {
              update: jest.fn(async () => ({})),
            },
          }),
        ),
      } as unknown as PrismaService;

      const configService = {
        get: jest.fn((key: string) => {
          if (key === 'WEBHOOK_PROVIDER_AKI_SECRET') return 'secret_aki';
          if (key === 'WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS') return '300';
          return undefined;
        }),
      } as unknown as ConfigService;

      const escrowService = {
        confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(
          async () => ({}),
        ),
      } as unknown as EscrowService;

      const inboxRepository = {
        createPending: jest.fn(async () => ({
          id: 'inbox-1',
          status: InboxEventStatus.PENDING,
        })),
        markFailed: jest.fn(),
      } as unknown as InboxRepository;

      const webhookSecurityEventRepository = {
        create: jest.fn(),
      } as unknown as WebhookSecurityEventRepository;

      const secretsProvider = {
        getSecret: jest.fn(async () => 'secret_aki'),
        signDigest: jest.fn(),
        verifySignature: jest.fn(),
      } as unknown as SecretsProvider;

      const receiver = new WebhookReceiver(
        prisma,
        configService,
        escrowService,
        inboxRepository,
        webhookSecurityEventRepository,
        secretsProvider,
      );

      return { receiver, inboxRepository, webhookSecurityEventRepository };
    }

    it('deve rejeitar webhook com assinatura HMAC invalida com 401 Unauthorized', async () => {
      const { receiver, inboxRepository, webhookSecurityEventRepository } =
        buildReceiver();

      const timestamp = `${Math.floor(Date.now() / 1000)}`;
      const payload = {
        providerEventId: 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
        providerCode: 'AKI',
        partnerId,
        eventType: 'payment.deposit.succeeded',
        transactionId: 'trx-1',
        paymentInstructionId: 'instruction-1',
        instructionType: PaymentInstructionType.DEPOSIT,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'aki_dep_ref_1',
        amountMinor: '1000',
        currency: 'AOA',
        occurredAt: '2026-06-02T12:30:45.000Z',
      };

      // Assinatura que nao corresponde ao segredo configurado
      const invalidSignature =
        'v1=0000000000000000000000000000000000000000000000000000000000000000';

      await expect(
        receiver.receiveProviderEvent({
          provider: 'aki',
          partnerId,
          providerEventId: 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
          providerTimestamp: timestamp,
          signature: invalidSignature,
          rawBody: Buffer.from(JSON.stringify(payload), 'utf8'),
          event: payload,
          context: { ipAddress: '10.0.0.1' },
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      // O inbox NAO deve ter sido criado
      expect(inboxRepository.createPending).not.toHaveBeenCalled();

      // O evento de seguranca DEVE ter sido registado
      expect(webhookSecurityEventRepository.create).toHaveBeenCalledTimes(1);
    });

    it('deve rejeitar webhook com formato de assinatura invalido', async () => {
      const { receiver, inboxRepository } = buildReceiver();

      const payload = {
        providerEventId: 'evt_02',
        providerCode: 'AKI',
        partnerId,
        eventType: 'payment.deposit.succeeded',
        transactionId: 'trx-1',
        paymentInstructionId: 'instruction-1',
        instructionType: PaymentInstructionType.DEPOSIT,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'aki_dep_ref_2',
        amountMinor: '1000',
        currency: 'AOA',
        occurredAt: '2026-06-02T12:30:45.000Z',
      };

      // Formato invalido (sem prefixo v1=)
      const malformedSignature = 'invalid-format-signature';

      await expect(
        receiver.receiveProviderEvent({
          provider: 'aki',
          partnerId,
          providerEventId: 'evt_02',
          providerTimestamp: `${Math.floor(Date.now() / 1000)}`,
          signature: malformedSignature,
          rawBody: Buffer.from(JSON.stringify(payload), 'utf8'),
          event: payload,
          context: { ipAddress: '10.0.0.1' },
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(inboxRepository.createPending).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Cenario 2: Instrucao de pagamento com status UNKNOWN
  // -------------------------------------------------------------------------
  describe('Cenario 2 — Instrucao de pagamento com status UNKNOWN', () => {
    it('deve marcar instrucao como UNKNOWN sem transitar o escrow nem gerar outbox', async () => {
      const store = makeStore();
      store.addEscrow({ status: EscrowStatus.PENDING_DEPOSIT });
      store.addInstruction({
        type: PaymentInstructionType.DEPOSIT,
        status: PaymentInstructionStatus.PROCESSING,
      });

      const tx = makeTx(store);
      const prisma = {
        $transaction: jest.fn(
          async (cb: (txArg: ReturnType<typeof makeTx>) => Promise<unknown>) =>
            cb(tx),
        ),
      } as unknown as PrismaService;

      const escrowTransitionService = {
        ensureFinancialPendingStatusBeforeFinalization: jest.fn(),
        moveEscrowToFailureStatusIfNeeded: jest.fn(),
        transitionStatusWithinTransaction: jest.fn(),
        resolveTransitionActorForSource: jest.fn(() => ({
          actorType: AuditActorType.WEBHOOK,
          actorId: 'psp',
        })),
      } as unknown as EscrowTransitionService;

      const escrowProviderResolutionService = {
        resolveReleaseProviderCodeInTransaction: jest.fn(async () => 'SANDBOX_PSP'),
        extractProviderCodeFromTransactionMetadata: jest.fn(() => 'SANDBOX_PSP'),
      } as unknown as EscrowProviderResolutionService;

      const orchestrator = new PaymentInstructionOrchestrator(
        prisma,
        escrowTransitionService,
        escrowProviderResolutionService,
      );

      await orchestrator.applyPaymentInstructionResultWithinTransaction(
        tx as unknown as Parameters<
          typeof orchestrator.applyPaymentInstructionResultWithinTransaction
        >[0],
        {
          partner: partnerA,
          transactionId: 'escrow-1',
          paymentInstructionId: 'instruction-1',
          instructionType: PaymentInstructionType.DEPOSIT,
          providerStatus: PaymentInstructionStatus.UNKNOWN,
          providerCode: 'SANDBOX_PSP',
          amountMinor: 1000n,
          currency: 'AOA',
          reason: 'Provedor reportou estado desconhecido.',
          context: {},
          actorType: AuditActorType.WEBHOOK,
          actorId: 'psp',
          source: 'PSP_WEBHOOK',
        },
      );

      // O escrow permanece no estado original — NAO transitou
      expect(store.escrows[0].status).toBe(EscrowStatus.PENDING_DEPOSIT);

      // A instrucao foi marcada como UNKNOWN
      expect(store.instructions[0].status).toBe(
        PaymentInstructionStatus.UNKNOWN,
      );

      // Nenhuma transicao de estado foi invocada
      expect(
        escrowTransitionService.transitionStatusWithinTransaction,
      ).not.toHaveBeenCalled();

      // Nenhum evento de outbox foi gerado
      expect(store.outbox).toHaveLength(0);
    });

    it('deve preservar escrow FUNDS_SECURED quando UNKNOWN chega para release', async () => {
      const store = makeStore();
      store.addEscrow({ status: EscrowStatus.FUNDS_SECURED });
      store.addInstruction({
        id: 'release-1',
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.PROCESSING,
      });

      const tx = makeTx(store);
      const prisma = {
        $transaction: jest.fn(
          async (cb: (txArg: ReturnType<typeof makeTx>) => Promise<unknown>) =>
            cb(tx),
        ),
      } as unknown as PrismaService;

      const escrowTransitionService = {
        ensureFinancialPendingStatusBeforeFinalization: jest.fn(),
        moveEscrowToFailureStatusIfNeeded: jest.fn(),
        transitionStatusWithinTransaction: jest.fn(),
        resolveTransitionActorForSource: jest.fn(() => ({
          actorType: AuditActorType.WEBHOOK,
          actorId: 'psp',
        })),
      } as unknown as EscrowTransitionService;

      const escrowProviderResolutionService = {
        resolveReleaseProviderCodeInTransaction: jest.fn(async () => 'SANDBOX_PSP'),
        extractProviderCodeFromTransactionMetadata: jest.fn(() => 'SANDBOX_PSP'),
      } as unknown as EscrowProviderResolutionService;

      const orchestrator = new PaymentInstructionOrchestrator(
        prisma,
        escrowTransitionService,
        escrowProviderResolutionService,
      );

      await orchestrator.applyPaymentInstructionResultWithinTransaction(
        tx as unknown as Parameters<
          typeof orchestrator.applyPaymentInstructionResultWithinTransaction
        >[0],
        {
          partner: partnerA,
          transactionId: 'escrow-1',
          paymentInstructionId: 'release-1',
          instructionType: PaymentInstructionType.RELEASE,
          providerStatus: PaymentInstructionStatus.UNKNOWN,
          providerCode: 'SANDBOX_PSP',
          amountMinor: 1000n,
          currency: 'AOA',
          reason: 'Estado desconhecido do provedor.',
          context: {},
          actorType: AuditActorType.WEBHOOK,
          actorId: 'psp',
          source: 'PSP_WEBHOOK',
        },
      );

      // Escrow permanece FUNDS_SECURED (nao transitou)
      expect(store.escrows[0].status).toBe(EscrowStatus.FUNDS_SECURED);

      // Instrucao marcada como UNKNOWN
      expect(store.instructions[0].status).toBe(
        PaymentInstructionStatus.UNKNOWN,
      );

      expect(store.outbox).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  // Cenario 3: Dead-letter apos exaustao de retries
  // -------------------------------------------------------------------------
  describe('Cenario 3 — Dead-letter apos exaustao de retries', () => {
    it('deve mover evento para DEAD_LETTER quando maxAttempts for excedido', async () => {
      // Evento perto do limite: attempts=2, maxAttempts=3
      const event = {
        id: 'dead-letter-event-1',
        partnerId: partnerA.id,
        transactionId: 'trx-dead-1',
        provider: 'AKI',
        providerEventId: 'evt-dead-1',
        eventType: 'payment.release.succeeded',
        signature: null,
        signatureValid: true,
        rawPayload: '{}',
        payload: {
          transactionId: 'trx-dead-1',
          paymentInstructionId: 'pi-dead-1',
          instructionType: PaymentInstructionType.RELEASE,
          instructionStatus: PaymentInstructionStatus.SUCCEEDED,
          providerCode: 'AKI',
          amountMinor: '1000',
          currency: 'AOA',
        },
        status: InboxEventStatus.PROCESSING,
        attempts: 2,
        maxAttempts: 3,
        nextAttemptAt: null,
        lockedAt: new Date(),
        lockedBy: 'worker-1',
        lastError: 'falha anterior',
        processedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const inboxRepository = {
        claimRetryBatch: jest.fn(async () => [event]),
        markProcessed: jest.fn(async () => false),
        markRetryFailure: jest.fn(
          async () => ({ updated: true, deadLettered: true }),
        ),
        countBacklog: jest.fn(async () => 1),
        listDeadLetter: jest.fn(),
        retryDeadLetter: jest.fn(),
      } as unknown as InboxRepository;

      // O processamento falha persistentemente
      const escrowService = {
        confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(
          async () => {
            throw new Error('falha persistente simulada');
          },
        ),
      } as unknown as EscrowService;

      const prisma = {
        $transaction: jest.fn(
          async (cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              partner: {
                findFirst: jest.fn(async () => ({
                  id: partnerA.id,
                  code: 'partner-a',
                  name: 'Partner A',
                  status: PartnerStatus.ACTIVE,
                })),
              },
            }),
        ),
      } as unknown as PrismaService;

      const configService = {
        get: jest.fn(() => undefined),
      } as unknown as ConfigService;

      const service = new InboxService(
        inboxRepository,
        escrowService,
        configService,
        prisma,
      );

      const result = await service.processFailedEvents('worker-1');

      // O evento foi contabilizado como processado e dead-lettered
      expect(result.processedCount).toBe(1);
      expect(result.deadLetterCount).toBe(1);

      // markRetryFailure foi chamado com os parametros corretos
      expect(inboxRepository.markRetryFailure).toHaveBeenCalledTimes(1);
      const retryCall = (
        inboxRepository.markRetryFailure as jest.Mock
      ).mock.calls[0][0];
      expect(retryCall.attempts).toBe(2); // attempts originais
      expect(retryCall.maxAttempts).toBe(3);
    });

    it('deve continuar a processar outros eventos apos um dead-letter (nao crasha)', async () => {
      // Dois eventos: um falha (vai a dead-letter) e outro bem-sucedido
      const event1 = {
        id: 'dead-letter-event-2a',
        partnerId: partnerA.id,
        transactionId: 'trx-dead-2a',
        provider: 'AKI',
        providerEventId: 'evt-dead-2a',
        eventType: 'payment.release.succeeded',
        signature: null,
        signatureValid: true,
        rawPayload: '{}',
        payload: {
          transactionId: 'trx-dead-2a',
          paymentInstructionId: 'pi-dead-2a',
          instructionType: PaymentInstructionType.RELEASE,
          instructionStatus: PaymentInstructionStatus.SUCCEEDED,
          providerCode: 'AKI',
          amountMinor: '1000',
          currency: 'AOA',
        },
        status: InboxEventStatus.PROCESSING,
        attempts: 2,
        maxAttempts: 3,
        nextAttemptAt: null,
        lockedAt: new Date(),
        lockedBy: 'worker-1',
        lastError: 'falha persistente',
        processedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const event2 = {
        id: 'success-event-2b',
        partnerId: partnerA.id,
        transactionId: 'trx-dead-2b',
        provider: 'AKI',
        providerEventId: 'evt-ok-2b',
        eventType: 'payment.release.succeeded',
        signature: null,
        signatureValid: true,
        rawPayload: '{}',
        payload: {
          transactionId: 'trx-dead-2b',
          paymentInstructionId: 'pi-ok-2b',
          instructionType: PaymentInstructionType.RELEASE,
          instructionStatus: PaymentInstructionStatus.SUCCEEDED,
          providerCode: 'AKI',
          amountMinor: '1000',
          currency: 'AOA',
        },
        status: InboxEventStatus.PROCESSING,
        attempts: 0,
        maxAttempts: 3,
        nextAttemptAt: null,
        lockedAt: new Date(),
        lockedBy: 'worker-1',
        lastError: null,
        processedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const inboxRepository = {
        claimRetryBatch: jest.fn(async () => [event1, event2]),
        markProcessed: jest.fn(async () => true),
        markRetryFailure: jest.fn(
          async () => ({ updated: true, deadLettered: true }),
        ),
        countBacklog: jest.fn(async () => 0),
        listDeadLetter: jest.fn(),
        retryDeadLetter: jest.fn(),
      } as unknown as InboxRepository;

      let callCount = 0;
      const escrowService = {
        confirmPaymentInstructionFromWebhookWithinTransaction: jest.fn(
          async () => {
            callCount += 1;
            if (callCount <= 1) {
              throw new Error('falha persistente simulada para event1');
            }
          },
        ),
      } as unknown as EscrowService;

      const prisma = {
        $transaction: jest.fn(
          async (cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              partner: {
                findFirst: jest.fn(async () => ({
                  id: partnerA.id,
                  code: 'partner-a',
                  name: 'Partner A',
                  status: PartnerStatus.ACTIVE,
                })),
              },
            }),
        ),
      } as unknown as PrismaService;

      const configService = {
        get: jest.fn(() => undefined),
      } as unknown as ConfigService;

      const service = new InboxService(
        inboxRepository,
        escrowService,
        configService,
        prisma,
      );

      // Isto NAO deve lancar excecao — o worker engole erros individuais
      const result = await service.processFailedEvents('worker-1');

      // O worker processou ambos os eventos sem crashar
      expect(result.processedCount).toBe(2);

      // Pelo menos um foi para dead-letter
      expect(result.deadLetterCount).toBeGreaterThan(0);
    });
  });

  // -------------------------------------------------------------------------
  // Cenario 4: Conflito de versao (optimistic concurrency)
  // -------------------------------------------------------------------------
  describe('Cenario 4 — Conflito de versao (optimistic concurrency)', () => {
    it('duas transicoes concorrentes: uma sucede e a segunda recebe ConflictException', async () => {
      // Setup: escrow em FUNDS_SECURED com versao 1
      const store = makeStore();
      store.addEscrow({
        status: EscrowStatus.FUNDS_SECURED,
        version: 1,
      });

      // Simula concorrencia: na primeira chamada o updateMany sucede,
      // na segunda falha com count=0 (versao desatualizada)
      let updateCallCount = 0;

      const tx = {
        escrowTransaction: {
          findFirst: jest.fn(async () => {
            const row = store.escrows[0];
            return row ? { ...row } : null;
          }),
          findUniqueOrThrow: jest.fn(async () => {
            const row = store.escrows[0];
            if (!row) throw new Error('Not found');
            return { ...row };
          }),
          updateMany: jest.fn(async () => {
            updateCallCount += 1;
            if (updateCallCount === 1) {
              store.escrows[0].status = EscrowStatus.DISPATCHED;
              store.escrows[0].version = 2;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          update: jest.fn(async () => store.escrows[0]),
        },
        paymentInstruction: {
          findFirst: jest.fn(async () => null),
        },
        outboxEvent: {
          create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            store.outbox.push(data);
            return data;
          }),
        },
      };

      const prisma = {
        $transaction: jest.fn(
          async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx),
        ),
      } as unknown as PrismaService;

      const ledgerPostingService = {
        recordForStatusTransition: jest.fn(),
        extractArkheFeeMinor: jest.fn(() => 0n),
      } as unknown as LedgerPostingService;

      const auditService = {
        recordInTransaction: jest.fn(async () => {}),
      };

      const escrowProviderResolutionService = {
        extractProviderCodeFromTransactionMetadata: jest.fn(() => 'SANDBOX_PSP'),
      } as unknown as EscrowProviderResolutionService;

      const service = new EscrowTransitionService(
        prisma,
        ledgerPostingService,
        auditService as never,
        escrowProviderResolutionService,
      );

      const transitionInput = {
        partner: partnerA,
        transactionId: 'escrow-1',
        toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER,
        actorId: partnerA.id,
        source: 'PARTNER_OPERATION' as const,
        context: {},
      };

      // Dispara duas transicoes concorrentes
      const firstResult = service.transitionStatus(transitionInput);
      const secondResult = service.transitionStatus(transitionInput);

      const results = await Promise.allSettled([firstResult, secondResult]);

      // Primeira: sucesso (status DISPATCHED)
      expect(results[0].status).toBe('fulfilled');

      // Segunda: rejeitada com ConflictException
      expect(results[1].status).toBe('rejected');
      if (results[1].status === 'rejected') {
        expect(results[1].reason).toBeInstanceOf(ConflictException);
      }

      // Estado final do escrow e DISPATCHED (nao corrompido)
      expect(store.escrows[0].status).toBe(EscrowStatus.DISPATCHED);
      expect(store.escrows[0].version).toBe(2);
    });
  });

  // -------------------------------------------------------------------------
  // Cenario 5: Timeout de transacao serializavel
  // -------------------------------------------------------------------------
  describe('Cenario 5 — Timeout de transacao serializavel', () => {
    it('deve lancar erro controlado apos exaustao de retries serializaveis (nao crashar)', async () => {
      let attemptCount = 0;
      const onRetry = jest.fn();
      const onExhausted = jest.fn();

      const operation = jest.fn(async () => {
        attemptCount += 1;
        const prismaError = new Prisma.PrismaClientKnownRequestError(
          'Serialization failure',
          { code: 'P2034', clientVersion: '5.0.0' },
        );
        throw prismaError;
      });

      await expect(
        withSerializableRetry(operation, {
          maxRetries: 3,
          baseDelayMs: 10,
          maxDelayMs: 50,
          jitterMs: 5,
          onRetry,
          onExhausted,
        }),
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

      // Tentativa inicial + 3 retries = 4
      expect(attemptCount).toBe(4);
      expect(operation).toHaveBeenCalledTimes(4);

      // onRetry foi chamado 3 vezes
      expect(onRetry).toHaveBeenCalledTimes(3);

      // onExhausted foi chamado 1 vez
      expect(onExhausted).toHaveBeenCalledTimes(1);
      expect(onExhausted).toHaveBeenCalledWith(
        expect.objectContaining({ attempts: 4 }),
      );
    });

    it('deve propagar erro nao-retryavel imediatamente sem tentar retry', async () => {
      const onRetry = jest.fn();
      const onExhausted = jest.fn();

      const operation = jest.fn(async () => {
        throw new Error('Erro nao relacionado a serializacao');
      });

      await expect(
        withSerializableRetry(operation, {
          maxRetries: 3,
          baseDelayMs: 10,
          maxDelayMs: 50,
          jitterMs: 5,
          onRetry,
          onExhausted,
        }),
      ).rejects.toThrow('Erro nao relacionado a serializacao');

      // Apenas 1 tentativa (sem retries)
      expect(operation).toHaveBeenCalledTimes(1);
      expect(onRetry).not.toHaveBeenCalled();
      expect(onExhausted).not.toHaveBeenCalled();
    });

    it('deve recuperar com sucesso apos falhas transientes de serializacao', async () => {
      let attemptCount = 0;

      const operation = jest.fn(async () => {
        attemptCount += 1;
        if (attemptCount <= 2) {
          const prismaError = new Prisma.PrismaClientKnownRequestError(
            'Serialization failure',
            { code: 'P2034', clientVersion: '5.0.0' },
          );
          throw prismaError;
        }
        return 'sucesso';
      });

      const result = await withSerializableRetry(operation, {
        maxRetries: 5,
        baseDelayMs: 10,
        maxDelayMs: 50,
        jitterMs: 5,
      });

      expect(result).toBe('sucesso');
      expect(attemptCount).toBe(3);
      expect(operation).toHaveBeenCalledTimes(3);
    });
  });
});
