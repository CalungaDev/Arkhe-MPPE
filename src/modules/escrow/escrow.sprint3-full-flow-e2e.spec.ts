import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../prisma/prisma.service';
import { EscrowService } from './application/escrow.service';
import { WebhookReceiver } from '../webhooks/application/webhook-receiver.service';
import {
  EscrowStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  PartnerStatus,
  AuditActorType,
  InboxEventStatus,
} from '@prisma/client';
import {
  OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED,
  OUTBOX_EVENT_ESCROW_STATUS_CHANGED,
} from '../../common/constants/outbox-event-types';

describe('Sprint 3 - Full Escrow Flow E2E com Mock PSP', () => {
  jest.setTimeout(60000);

  let app: INestApplication;
  let prisma: PrismaService;
  let escrowService: EscrowService;
  let webhookReceiver: WebhookReceiver;

  let partner: { id: string; code: string; name: string };

  const uniqueId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get(PrismaService);
    escrowService = moduleFixture.get(EscrowService);
    webhookReceiver = moduleFixture.get(WebhookReceiver);

    const code = `E2E_FULL_${uniqueId().toUpperCase().replace(/-/g, '_').slice(0, 20)}`;
    const created = await prisma.partner.create({
      data: {
        name: `E2E Full Flow ${uniqueId()}`,
        code,
        apiKeyHash: `test-hash-${uniqueId()}`,
        status: PartnerStatus.ACTIVE,
      },
    });

    partner = {
      id: created.id,
      code: created.code,
      name: created.name,
    };

    await prisma.partnerPaymentProvider.create({
      data: {
        partnerId: partner.id,
        providerCode: 'SANDBOX_PSP',
        status: 'ACTIVE',
      },
    });
  });

  afterAll(async () => {
    if (partner?.id) {
      await prisma.outboxEvent.deleteMany({ where: { partnerId: partner.id } });
      await prisma.inboxEvent.deleteMany({ where: { partnerId: partner.id } });
      await prisma.paymentInstruction.deleteMany({ where: { partnerId: partner.id } });
      await prisma.escrowEvidence.deleteMany({
        where: { escrow: { partnerId: partner.id } },
      });
      await prisma.inspectionSession.deleteMany({
        where: { escrow: { partnerId: partner.id } },
      });
      await prisma.partnerPaymentProvider.deleteMany({ where: { partnerId: partner.id } });
    }

    await app.close();
  });

  describe('Fluxo completo: criacao -> deposito -> release -> outbox -> COMPLETED', () => {
    let escrowId: string;
    let depositInstructionId: string;
    let releaseInstructionId: string;
    const amountMinorStr = '100000';
    const amountMinorBig = BigInt(amountMinorStr);
    const currency = 'AOA';

    const partnerCtx = () => ({
      id: partner.id,
      code: partner.code,
      name: partner.name,
      status: PartnerStatus.ACTIVE as PartnerStatus,
      apiKeyScopes: [],
    });

    it('Step 1: deve criar escrow em PENDING_DEPOSIT com PaymentInstruction e outbox', async () => {
      const transaction = await escrowService.createEscrow(
        partnerCtx(),
        {
          amountMinor: amountMinorStr,
          currency,
          buyerReference: 'buyer-e2e',
          sellerReference: 'seller-e2e',
          description: 'E2E Full Flow Test',
          providerCode: 'SANDBOX_PSP',
        },
        uniqueId(),
        {},
      );

      escrowId = transaction.id;
      expect(transaction.status).toBe(EscrowStatus.PENDING_DEPOSIT);
      expect(transaction.amountMinor).toBe(amountMinorBig);
      expect(transaction.currency).toBe(currency);

      const instructions = await prisma.paymentInstruction.findMany({
        where: { transactionId: escrowId },
      });
      expect(instructions).toHaveLength(1);
      expect(instructions[0].type).toBe(PaymentInstructionType.DEPOSIT);
      expect(instructions[0].status).toBe(PaymentInstructionStatus.PENDING);
      expect(instructions[0].providerCode).toBe('SANDBOX_PSP');
      depositInstructionId = instructions[0].id;

      const outboxEvents = await prisma.outboxEvent.findMany({
        where: { transactionId: escrowId },
        orderBy: { createdAt: 'asc' },
      });
      expect(outboxEvents.length).toBeGreaterThanOrEqual(1);
      const eventTypes = outboxEvents.map((e) => e.eventType);
      expect(eventTypes).toContain(OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED);
    });

    it('Step 2: deve aguardar dispatch do outbox e confirmar deposito via webhook simulado', async () => {
      // Aguardar o outbox worker despachar a instrucao (status PROCESSING com providerReference)
      for (let attempt = 0; attempt < 30; attempt++) {
        const pi = await prisma.paymentInstruction.findUniqueOrThrow({
          where: { id: depositInstructionId },
        });
        if (pi.status === PaymentInstructionStatus.PROCESSING) break;
        await sleep(1000);
      }

      const result = await webhookReceiver.simulateSandboxInstructionWebhook({
        paymentInstructionId: depositInstructionId,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        reason: 'Deposito confirmado pelo provedor mock.',
        context: {},
      });

      expect(result.status).toBe(InboxEventStatus.PROCESSED);

      const instruction = await prisma.paymentInstruction.findUniqueOrThrow({
        where: { id: depositInstructionId },
      });
      expect(instruction.status).toBe(PaymentInstructionStatus.SUCCEEDED);

      const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
        where: { id: escrowId },
      });
      expect(escrow.status).toBe(EscrowStatus.FUNDS_SECURED);
      expect(escrow.fundsSecuredAt).toBeTruthy();

      const auditLogs = await prisma.auditLog.findMany({
        where: { transactionId: escrowId },
        orderBy: { createdAt: 'asc' },
      });
      const statusChanges = auditLogs.filter(
        (l) => l.toStatus === EscrowStatus.FUNDS_SECURED,
      );
      expect(statusChanges.length).toBeGreaterThanOrEqual(1);
    });

    it('Step 3: deve transitar DISPATCHED e DELIVERED via operacoes do parceiro', async () => {
      const dispatched = await escrowService.transitionStatus({
        partner: partnerCtx(),
        transactionId: escrowId,
        toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER,
        source: 'PARTNER_OPERATION',
        context: {},
      });
      expect(dispatched.status).toBe(EscrowStatus.DISPATCHED);
      expect(dispatched.dispatchedAt).toBeTruthy();

      const delivered = await escrowService.transitionStatus({
        partner: partnerCtx(),
        transactionId: escrowId,
        toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.PARTNER,
        source: 'PARTNER_OPERATION',
        context: {},
      });
      expect(delivered.status).toBe(EscrowStatus.DELIVERED);
      expect(delivered.deliveredAt).toBeTruthy();
    });

    it('Step 4: deve solicitar release e transitar para RELEASE_PENDING', async () => {
      const instruction = await escrowService.releasePayment({
        partner: partnerCtx(),
        transactionId: escrowId,
        idempotencyKey: uniqueId(),
        source: 'PARTNER_REQUEST_RELEASE',
      });

      releaseInstructionId = instruction.id;
      expect(instruction.type).toBe(PaymentInstructionType.RELEASE);
      expect(instruction.status).toBe(PaymentInstructionStatus.PENDING);
      expect(instruction.providerCode).toBe('SANDBOX_PSP');

      const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
        where: { id: escrowId },
      });
      expect(escrow.status).toBe(EscrowStatus.RELEASE_PENDING);
    });

    it('Step 5: deve aguardar dispatch da release e confirmar via webhook simulado', async () => {
      // Aguardar o outbox worker despachar a instrucao de release
      for (let attempt = 0; attempt < 30; attempt++) {
        const pi = await prisma.paymentInstruction.findUniqueOrThrow({
          where: { id: releaseInstructionId },
        });
        if (pi.status === PaymentInstructionStatus.PROCESSING) break;
        await sleep(1000);
      }

      const result = await webhookReceiver.simulateSandboxInstructionWebhook({
        paymentInstructionId: releaseInstructionId,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        reason: 'Liberacao confirmada pelo provedor mock.',
        context: {},
      });

      expect(result.status).toBe(InboxEventStatus.PROCESSED);

      const instruction = await prisma.paymentInstruction.findUniqueOrThrow({
        where: { id: releaseInstructionId },
      });
      expect(instruction.status).toBe(PaymentInstructionStatus.SUCCEEDED);

      const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
        where: { id: escrowId },
      });
      expect(escrow.status).toBe(EscrowStatus.COMPLETED);
      expect(escrow.completedAt).toBeTruthy();
    });

    it('Step 6: deve verificar outbox com eventos de status change', async () => {
      const outboxEvents = await prisma.outboxEvent.findMany({
        where: { transactionId: escrowId },
        orderBy: { createdAt: 'asc' },
      });

      const eventTypes = outboxEvents.map((e) => e.eventType);

      expect(eventTypes).toContain(OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED);
      expect(eventTypes).toContain(OUTBOX_EVENT_ESCROW_STATUS_CHANGED);

      const completedEvents = outboxEvents.filter((e) => {
        if (e.eventType !== OUTBOX_EVENT_ESCROW_STATUS_CHANGED) return false;
        const payload = e.payload as Record<string, unknown> | null;
        return payload?.toStatus === EscrowStatus.COMPLETED;
      });
      expect(completedEvents.length).toBeGreaterThanOrEqual(1);
    });

    it('Step 7: deve ter trilha de auditoria completa', async () => {
      const auditLogs = await prisma.auditLog.findMany({
        where: { transactionId: escrowId },
        orderBy: { createdAt: 'asc' },
      });

      expect(auditLogs.length).toBeGreaterThanOrEqual(5);

      const registeredStatuses = auditLogs
        .filter((l) => l.toStatus)
        .map((l) => l.toStatus);

      expect(registeredStatuses).toContain(EscrowStatus.PENDING_DEPOSIT);
      expect(registeredStatuses).toContain(EscrowStatus.FUNDS_SECURED);
      expect(registeredStatuses).toContain(EscrowStatus.DISPATCHED);
      expect(registeredStatuses).toContain(EscrowStatus.DELIVERED);
      expect(registeredStatuses).toContain(EscrowStatus.COMPLETED);
    });

    it('Step 8: deve ter entradas de ledger para cada evento financeiro', async () => {
      const ledgerEntries = await prisma.ledgerEntry.findMany({
        where: { transactionId: escrowId },
        orderBy: { createdAt: 'asc' },
      });

      expect(ledgerEntries.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Idempotencia', () => {
    function pc() {
      return {
        id: partner.id,
        code: partner.code,
        name: partner.name,
        status: PartnerStatus.ACTIVE as PartnerStatus,
        apiKeyScopes: [],
      };
    }

    it('deve retornar o mesmo escrow para Idempotency-Key igual com mesmo payload', async () => {
      const key = uniqueId();
      const dto = {
        amountMinor: '200000',
        currency: 'AOA',
        buyerReference: 'buyer-idem',
        sellerReference: 'seller-idem',
        providerCode: 'SANDBOX_PSP',
      };

      const first = await escrowService.createEscrow(pc(), dto, key, {});
      const second = await escrowService.createEscrow(pc(), dto, key, {});

      expect(second.id).toBe(first.id);
      expect(second.status).toBe(first.status);

      await prisma.outboxEvent.deleteMany({ where: { transactionId: first.id } });
      await prisma.inboxEvent.deleteMany({ where: { transactionId: first.id } });
      await prisma.paymentInstruction.deleteMany({ where: { transactionId: first.id } });
    });

    it('deve processar webhook duplicado de forma idempotente na inbox', async () => {
      const transaction = await escrowService.createEscrow(
        pc(),
        {
          amountMinor: '150000',
          currency: 'AOA',
          buyerReference: 'buyer-inbox-idem',
          sellerReference: 'seller-inbox-idem',
          providerCode: 'SANDBOX_PSP',
        },
        uniqueId(),
        {},
      );

      const depInstruction = await prisma.paymentInstruction.findFirstOrThrow({
        where: { transactionId: transaction.id, type: PaymentInstructionType.DEPOSIT },
      });

      // Aguardar outbox dispatch
      for (let attempt = 0; attempt < 30; attempt++) {
        const pi = await prisma.paymentInstruction.findUniqueOrThrow({
          where: { id: depInstruction.id },
        });
        if (pi.status === PaymentInstructionStatus.PROCESSING) break;
        await sleep(1000);
      }

      const first = await webhookReceiver.simulateSandboxInstructionWebhook({
        paymentInstructionId: depInstruction.id,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        reason: 'Primeiro webhook.',
        context: {},
      });
      expect(first.status).toBe(InboxEventStatus.PROCESSED);

      const second = await webhookReceiver.simulateSandboxInstructionWebhook({
        paymentInstructionId: depInstruction.id,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        reason: 'Segundo webhook.',
        providerEventId: `dup-${uniqueId()}`,
        context: {},
      });

      const instruction = await prisma.paymentInstruction.findUniqueOrThrow({
        where: { id: depInstruction.id },
      });
      expect(instruction.status).toBe(PaymentInstructionStatus.SUCCEEDED);

      const inboxEvents = await prisma.inboxEvent.findMany({
        where: { transactionId: transaction.id },
      });
      expect(inboxEvents.length).toBeGreaterThanOrEqual(2);

      await prisma.outboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.inboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.paymentInstruction.deleteMany({ where: { transactionId: transaction.id } });
    });

    it('deve retornar instrucao existente para release idempotente', async () => {
      const transaction = await escrowService.createEscrow(
        pc(),
        {
          amountMinor: '250000',
          currency: 'AOA',
          buyerReference: 'buyer-rel-idem',
          sellerReference: 'seller-rel-idem',
          providerCode: 'SANDBOX_PSP',
        },
        uniqueId(),
        {},
      );

      const depInstruction = await prisma.paymentInstruction.findFirstOrThrow({
        where: { transactionId: transaction.id, type: PaymentInstructionType.DEPOSIT },
      });

      for (let attempt = 0; attempt < 30; attempt++) {
        const pi = await prisma.paymentInstruction.findUniqueOrThrow({
          where: { id: depInstruction.id },
        });
        if (pi.status === PaymentInstructionStatus.PROCESSING) break;
        await sleep(1000);
      }

      await webhookReceiver.simulateSandboxInstructionWebhook({
        paymentInstructionId: depInstruction.id,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        reason: 'Deposito.',
        context: {},
      });

      await escrowService.transitionStatus({
        partner: pc(),
        transactionId: transaction.id,
        toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER,
        source: 'PARTNER_OPERATION',
        context: {},
      });
      await escrowService.transitionStatus({
        partner: pc(),
        transactionId: transaction.id,
        toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.PARTNER,
        source: 'PARTNER_OPERATION',
        context: {},
      });

      const releaseKey = uniqueId();

      const first = await escrowService.releasePayment({
        partner: pc(),
        transactionId: transaction.id,
        idempotencyKey: releaseKey,
        source: 'PARTNER_REQUEST_RELEASE',
      });

      const second = await escrowService.releasePayment({
        partner: pc(),
        transactionId: transaction.id,
        idempotencyKey: releaseKey,
        source: 'PARTNER_REQUEST_RELEASE',
      });

      expect(second.id).toBe(first.id);
      expect(second.type).toBe(PaymentInstructionType.RELEASE);

      await prisma.outboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.inboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.paymentInstruction.deleteMany({ where: { transactionId: transaction.id } });
    });
  });

  describe('Concorrencia', () => {
    it('deve processar confirmacoes de deposito concorrentes sem corromper estado', async () => {
      const transaction = await escrowService.createEscrow(
        {
          id: partner.id,
          code: partner.code,
          name: partner.name,
          status: PartnerStatus.ACTIVE,
          apiKeyScopes: [],
        },
        {
          amountMinor: '500000',
          currency: 'AOA',
          buyerReference: 'buyer-conc',
          sellerReference: 'seller-conc',
          providerCode: 'SANDBOX_PSP',
        },
        uniqueId(),
        {},
      );

      const depInstruction = await prisma.paymentInstruction.findFirstOrThrow({
        where: { transactionId: transaction.id, type: PaymentInstructionType.DEPOSIT },
      });

      // Aguardar outbox dispatch antes dos webhooks concorrentes
      for (let attempt = 0; attempt < 30; attempt++) {
        const pi = await prisma.paymentInstruction.findUniqueOrThrow({
          where: { id: depInstruction.id },
        });
        if (pi.status === PaymentInstructionStatus.PROCESSING) break;
        await sleep(1000);
      }

      const results = await Promise.allSettled(
        Array.from({ length: 5 }).map((_, i) =>
          webhookReceiver.simulateSandboxInstructionWebhook({
            paymentInstructionId: depInstruction.id,
            instructionStatus: PaymentInstructionStatus.SUCCEEDED,
            reason: `Webhook concorrente ${i + 1}.`,
            providerEventId: `conc-${uniqueId()}-${i}`,
            context: {},
          }),
        ),
      );

      const succeeded = results.filter(
        (r) =>
          r.status === 'fulfilled' && r.value.status === InboxEventStatus.PROCESSED,
      );

      expect(succeeded.length).toBeGreaterThanOrEqual(1);

      const finalInstruction = await prisma.paymentInstruction.findUniqueOrThrow({
        where: { id: depInstruction.id },
      });
      expect(finalInstruction.status).toBe(PaymentInstructionStatus.SUCCEEDED);

      const finalEscrow = await prisma.escrowTransaction.findUniqueOrThrow({
        where: { id: transaction.id },
      });
      expect(finalEscrow.status).toBe(EscrowStatus.FUNDS_SECURED);

      await prisma.outboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.inboxEvent.deleteMany({ where: { transactionId: transaction.id } });
      await prisma.paymentInstruction.deleteMany({ where: { transactionId: transaction.id } });
    });
  });
});
