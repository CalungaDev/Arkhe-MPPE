import { CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AuditActorType,
  EscrowStatus,
  LedgerAccountType,
  LedgerDirection,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
} from '@prisma/client';
import { AdminAuthController } from '../../auth/interfaces/admin-auth.controller';
import { AdminSessionService } from '../../auth/services/admin-session.service';
import { PartnerAuthGuard } from '../../auth/guards/partner-auth.guard';
import { PartnerPreAuthThrottlerGuard } from '../../auth/guards/partner-preauth-throttler.guard';
import { PartnerThrottlerGuard } from '../../auth/guards/partner-throttler.guard';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { AdminLoginThrottlerGuard } from '../../auth/guards/admin-login-throttler.guard';
import { WebhookThrottlerGuard } from '../../webhooks/interfaces/webhook-throttler.guard';
import { PartnersController } from '../../partners/interfaces/partners.controller';
import { PartnersService } from '../../partners/application/partners.service';
import { WebhooksController } from '../../webhooks/interfaces/webhooks.controller';
import { WebhookReceiver } from '../../webhooks/application/webhook-receiver.service';
import { LedgerVerificationService } from '../../ledger/application/ledger-verification.service';
import { EscrowController } from './escrow.controller';
import { CreateEscrowUseCase } from '../application/use-cases/create-escrow.use-case';
import { RequestReleaseUseCase } from '../application/use-cases/request-release.use-case';
import { RequestRefundUseCase } from '../application/use-cases/request-refund.use-case';
import { TransitionEscrowStatusUseCase } from '../application/use-cases/transition-escrow-status.use-case';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { ProviderWebhookEventDto } from '../../webhooks/interfaces/dto/provider-webhook-event.dto';
import { EscrowStrategy } from '../domain/escrow-strategy';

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
  ledger: LedgerRow[];
};

class AllowAllGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('Sprint 3 - Fluxo financeiro ponta a ponta', () => {
  let app: INestApplication;
  let currentPartner: CurrentPartner | null = null;
  let currentApiKey = 'arkhe_pk_test_123';
  const store: Store = {
    escrows: [],
    instructions: [],
    ledger: [],
  };

  const adminSessionService = {
    validateLogin: jest.fn(),
    issueSession: jest.fn(),
  };

  const partnersService = {
    createPartner: jest.fn(),
  };

  const createEscrowUseCase = {
    execute: jest.fn(),
  };

  const requestReleaseUseCase = {
    execute: jest.fn(),
  };

  const requestRefundUseCase = {
    execute: jest.fn(),
  };

  const transitionEscrowStatusUseCase = {
    execute: jest.fn(),
  };

  const escrowRepository = {
    findByIdForPartner: jest.fn(),
    listPaymentInstructionsForPartner: jest.fn(),
    listLedgerEntriesForPartner: jest.fn(),
  };

  const webhookReceiver = {
    receiveProviderEvent: jest.fn(),
  };

  const makeEscrowResponse = (row: EscrowRow) => ({
    id: row.id,
    externalReference: row.externalReference,
    amountMinor: row.amountMinor.toString(),
    currency: row.currency,
    status: row.status,
    version: row.version,
    buyerReference: row.buyerReference,
    sellerReference: row.sellerReference,
    escrowStrategy: (row.metadata?.escrowStrategy as EscrowStrategy | undefined) ?? EscrowStrategy.STANDARD,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });

  const makeInstructionResponse = (row: InstructionRow) => ({
    id: row.id,
    transactionId: row.transactionId,
    type: row.type,
    amountMinor: row.amountMinor.toString(),
    currency: row.currency,
    status: row.status,
    providerCode: row.providerCode,
    providerReference: row.providerReference,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
  });

  const addLedgerEntries = (partnerId: string, transactionId: string, amountMinor: bigint, currency: string, status: EscrowStatus) => {
    const entries =
      status === EscrowStatus.FUNDS_SECURED
        ? [
            { direction: LedgerDirection.DEBIT, accountType: LedgerAccountType.BUYER },
            { direction: LedgerDirection.CREDIT, accountType: LedgerAccountType.ESCROW_CONTROL },
          ]
        : status === EscrowStatus.COMPLETED
          ? [
              { direction: LedgerDirection.DEBIT, accountType: LedgerAccountType.ESCROW_CONTROL },
              { direction: LedgerDirection.CREDIT, accountType: LedgerAccountType.SELLER },
            ]
          : [
              { direction: LedgerDirection.DEBIT, accountType: LedgerAccountType.ESCROW_CONTROL },
              { direction: LedgerDirection.CREDIT, accountType: LedgerAccountType.BUYER },
            ];

    for (const entry of entries) {
      store.ledger.push({
        id: `ledger-${store.ledger.length + 1}`,
        partnerId,
        transactionId,
        direction: entry.direction,
        accountType: entry.accountType,
        amountMinor,
        currency,
        reference: `STATUS:${status}`,
        ledgerHash: null,
        createdAt: new Date(),
      });
    }
  };

  const findEscrow = (partnerId: string, id: string) =>
    store.escrows.find((row) => row.partnerId === partnerId && row.id === id) ?? null;

  beforeEach(async () => {
    jest.resetAllMocks();
    store.escrows.length = 0;
    store.instructions.length = 0;
    store.ledger.length = 0;
    currentPartner = null;
    currentApiKey = 'arkhe_pk_test_123';

    adminSessionService.validateLogin.mockResolvedValue(['SUPER_ADMIN']);
    adminSessionService.issueSession.mockResolvedValue({
      accessToken: 'admin-token',
      expiresAt: new Date('2026-06-02T12:00:00.000Z'),
    });

    partnersService.createPartner.mockImplementation(async (input: { name: string; code: string }) => {
      currentPartner = {
        id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        code: input.code,
        name: input.name,
        status: PartnerStatus.ACTIVE,
        apiKeyScopes: ['escrows:create', 'escrows:read', 'escrows:transition'],
      };
      currentApiKey = 'arkhe_pk_test_123';
      return {
        id: currentPartner.id,
        code: currentPartner.code,
        apiKey: currentApiKey,
      };
    });

    createEscrowUseCase.execute.mockImplementation(async (partner: CurrentPartner, dto: any, idempotencyKey?: string) => {
      const now = new Date('2026-06-02T12:00:00.000Z');
      const row: EscrowRow = {
        id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
        partnerId: partner.id,
        externalReference: dto.externalReference ?? 'ORDER-92831',
        idempotencyKey: idempotencyKey ?? 'idem-create-1',
        requestHash: 'request-hash-create',
        amountMinor: BigInt(dto.amountMinor),
        currency: dto.currency,
        status: EscrowStatus.PENDING_DEPOSIT,
        version: 1,
        buyerReference: dto.buyerReference,
        sellerReference: dto.sellerReference,
        description: dto.description ?? null,
        metadata: {
          ...(dto.metadata ?? {}),
          escrowStrategy: dto.escrowStrategy ?? EscrowStrategy.STANDARD,
          providerCode: dto.providerCode ?? 'SANDBOX_PSP',
        },
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        fundsSecuredAt: null,
        dispatchedAt: null,
        deliveredAt: null,
        completedAt: null,
        refundedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      store.escrows.push(row);
      store.instructions.push({
        id: '57f4f930-75e4-4cf0-99ec-8e247237741a',
        partnerId: partner.id,
        transactionId: row.id,
        type: PaymentInstructionType.DEPOSIT,
        status: PaymentInstructionStatus.PENDING,
        amountMinor: row.amountMinor,
        currency: row.currency,
        providerCode: row.metadata?.providerCode as string,
        providerReference: null,
        idempotencyKey: `deposit:${row.id}`,
        failureCode: null,
        failureMessage: null,
        createdAt: now,
        updatedAt: now,
      });
      return row;
    });

    requestReleaseUseCase.execute.mockImplementation(async (input: { partner: CurrentPartner; transactionId: string; idempotencyKey?: string; provider?: string }) => {
      const row = findEscrow(input.partner.id, input.transactionId);
      if (!row) {
        throw new UnauthorizedException('Transacao de escrow nao encontrada para o parceiro autenticado.');
      }

      row.status = EscrowStatus.RELEASE_PENDING;
      row.updatedAt = new Date('2026-06-02T12:05:00.000Z');
      row.version += 1;

      const instruction: InstructionRow = {
        id: 'b7c7b5a4-3c1c-4ad6-9e0b-4b1d7fb3b6d8',
        partnerId: input.partner.id,
        transactionId: row.id,
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.PENDING,
        amountMinor: row.amountMinor,
        currency: row.currency,
        providerCode: input.provider ?? (row.metadata?.providerCode as string) ?? 'SANDBOX_PSP',
        providerReference: null,
        idempotencyKey: input.idempotencyKey ?? `release:${row.id}`,
        failureCode: null,
        failureMessage: null,
        createdAt: new Date('2026-06-02T12:05:00.000Z'),
        updatedAt: new Date('2026-06-02T12:05:00.000Z'),
      };
      store.instructions.push(instruction);
      return instruction;
    });

    requestRefundUseCase.execute.mockImplementation(async (input: { partner: CurrentPartner; transactionId: string; idempotencyKey?: string; provider?: string }) => {
      const row = findEscrow(input.partner.id, input.transactionId);
      if (!row) {
        throw new UnauthorizedException('Transacao de escrow nao encontrada para o parceiro autenticado.');
      }

      row.status = EscrowStatus.REFUND_PENDING;
      row.updatedAt = new Date('2026-06-02T12:10:00.000Z');
      row.version += 1;

      const instruction: InstructionRow = {
        id: 'f2c8f455-9f86-47b5-a7b0-8aa1b8224c65',
        partnerId: input.partner.id,
        transactionId: row.id,
        type: PaymentInstructionType.REFUND,
        status: PaymentInstructionStatus.PENDING,
        amountMinor: row.amountMinor,
        currency: row.currency,
        providerCode: input.provider ?? (row.metadata?.providerCode as string) ?? 'SANDBOX_PSP',
        providerReference: null,
        idempotencyKey: input.idempotencyKey ?? `refund:${row.id}`,
        failureCode: null,
        failureMessage: null,
        createdAt: new Date('2026-06-02T12:10:00.000Z'),
        updatedAt: new Date('2026-06-02T12:10:00.000Z'),
      };
      store.instructions.push(instruction);
      return instruction;
    });

    transitionEscrowStatusUseCase.execute.mockImplementation(async (input: any) => {
      const row = findEscrow(input.partner.id, input.transactionId);
      if (!row) {
        throw new UnauthorizedException('Transacao de escrow nao encontrada para o parceiro autenticado.');
      }

      row.status = input.toStatus;
      row.version += 1;
      row.updatedAt = new Date('2026-06-02T12:04:00.000Z');
      if (input.toStatus === EscrowStatus.DISPATCHED) {
        row.dispatchedAt = new Date('2026-06-02T12:04:00.000Z');
      }
      if (input.toStatus === EscrowStatus.DELIVERED) {
        row.deliveredAt = new Date('2026-06-02T12:04:30.000Z');
      }
      if (input.toStatus === EscrowStatus.DISPUTE) {
        row.metadata = {
          ...(row.metadata ?? {}),
          dispute: input.auditMetadata?.dispute ?? { openedBy: 'PARTNER' },
        };
      }

      return row;
    });

    escrowRepository.findByIdForPartner.mockImplementation(async (partnerId: string, id: string) => findEscrow(partnerId, id));
    escrowRepository.listPaymentInstructionsForPartner.mockImplementation(async (partnerId: string, id: string) =>
      store.instructions.filter((row) => row.partnerId === partnerId && row.transactionId === id),
    );
    escrowRepository.listLedgerEntriesForPartner.mockImplementation(async (partnerId: string, id: string) =>
      store.ledger.filter((row) => row.partnerId === partnerId && row.transactionId === id),
    );

    webhookReceiver.receiveProviderEvent.mockImplementation(async (input: {
      partnerId?: string;
      providerEventId?: string;
      event: ProviderWebhookEventDto;
    }) => {
      if (!input.partnerId || !currentPartner || input.partnerId !== currentPartner.id) {
        throw new UnauthorizedException('Cabecalho x-partner-id invalido para webhooks de provedores.');
      }

      const escrow = findEscrow(input.partnerId, input.event.transactionId);
      if (!escrow) {
        throw new UnauthorizedException('Transacao de escrow nao encontrada para o parceiro autenticado.');
      }

      const instruction = store.instructions.find((row) => row.id === input.event.paymentInstructionId && row.transactionId === escrow.id);
      if (!instruction) {
        throw new UnauthorizedException('Instrucao de pagamento nao encontrada para o webhook.');
      }

      instruction.status = input.event.instructionStatus;
      instruction.providerReference = input.event.providerReference ?? instruction.providerReference;
      instruction.updatedAt = new Date(input.event.occurredAt);

      if (input.event.instructionStatus === PaymentInstructionStatus.SUCCEEDED) {
        if (input.event.instructionType === PaymentInstructionType.DEPOSIT) {
          escrow.status = EscrowStatus.FUNDS_SECURED;
          escrow.fundsSecuredAt = new Date(input.event.occurredAt);
          escrow.updatedAt = new Date(input.event.occurredAt);
          escrow.version += 1;
          addLedgerEntries(escrow.partnerId, escrow.id, escrow.amountMinor, escrow.currency, EscrowStatus.FUNDS_SECURED);
        }

        if (input.event.instructionType === PaymentInstructionType.RELEASE) {
          escrow.status = EscrowStatus.COMPLETED;
          escrow.completedAt = new Date(input.event.occurredAt);
          escrow.updatedAt = new Date(input.event.occurredAt);
          escrow.version += 1;
          addLedgerEntries(escrow.partnerId, escrow.id, escrow.amountMinor, escrow.currency, EscrowStatus.COMPLETED);
        }

        if (input.event.instructionType === PaymentInstructionType.REFUND) {
          escrow.status = EscrowStatus.REFUNDED;
          escrow.refundedAt = new Date(input.event.occurredAt);
          escrow.updatedAt = new Date(input.event.occurredAt);
          escrow.version += 1;
          addLedgerEntries(escrow.partnerId, escrow.id, escrow.amountMinor, escrow.currency, EscrowStatus.REFUNDED);
        }
      }

      return {
        received: true,
        provider: input.event.providerCode,
        providerEventId: input.providerEventId,
        status: 'PROCESSED',
        message: 'Webhook recebido e processado com sucesso.',
      };
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminAuthController, PartnersController, EscrowController, WebhooksController],
      providers: [
        {
          provide: AdminSessionService,
          useValue: adminSessionService,
        },
        {
          provide: PartnersService,
          useValue: partnersService,
        },
        {
          provide: CreateEscrowUseCase,
          useValue: createEscrowUseCase,
        },
        {
          provide: RequestReleaseUseCase,
          useValue: requestReleaseUseCase,
        },
        {
          provide: RequestRefundUseCase,
          useValue: requestRefundUseCase,
        },
        {
          provide: TransitionEscrowStatusUseCase,
          useValue: transitionEscrowStatusUseCase,
        },
        {
          provide: EscrowRepository,
          useValue: escrowRepository,
        },
        {
          provide: WebhookReceiver,
          useValue: webhookReceiver,
        },
        {
          provide: LedgerVerificationService,
          useValue: {
            verifyTransaction: jest.fn().mockResolvedValue({ isValid: true, totalEntries: 0 }),
            verifyRecentTransactions: jest.fn().mockResolvedValue({ scanned: 0, valid: 0, corrupted: 0, errors: [] }),
          },
        },
      ],
    })
      .overrideGuard(AdminAuthGuard)
      .useValue(new AllowAllGuard())
      .overrideGuard(PartnerPreAuthThrottlerGuard)
      .useValue(new AllowAllGuard())
      .overrideGuard(PartnerAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined>; partner?: CurrentPartner }>();
          const partnerId = request.headers['x-partner-id'];
          const apiKey = request.headers['x-api-key'];
          const partnerIdValue = Array.isArray(partnerId) ? partnerId[0] : partnerId;
          const apiKeyValue = Array.isArray(apiKey) ? apiKey[0] : apiKey;

          if (!currentPartner || partnerIdValue !== currentPartner.id || apiKeyValue !== currentApiKey) {
            throw new UnauthorizedException('Credenciais do parceiro invalidas.');
          }

          request.partner = currentPartner;
          return true;
        },
      })
      .overrideGuard(PartnerThrottlerGuard)
      .useValue(new AllowAllGuard())
      .overrideGuard(AdminLoginThrottlerGuard)
      .useValue(new AllowAllGuard())
      .overrideGuard(WebhookThrottlerGuard)
      .useValue(new AllowAllGuard())
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: {
          enableImplicitConversion: false,
        },
      }),
    );
    await app.init();
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close();
  });

  it('deve executar o fluxo financeiro completo de deposito, release e completion', async () => {
    const loginRes = await fetch(`${await app.getUrl()}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'AdminPass#123',
      }),
    });

    expect(loginRes.status).toBe(201);

    const partnerRes = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Aki',
        code: 'aki',
        webhookUrl: 'https://partner.co.ao/webhooks/arkhe',
        scopes: ['escrows:create', 'escrows:read', 'escrows:transition'],
        defaultProviderCode: 'SANDBOX_PSP',
      }),
    });

    expect(partnerRes.status).toBe(201);
    const partnerBody = await partnerRes.json();
    expect(partnerBody).toEqual({
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      code: 'aki',
      apiKey: 'arkhe_pk_test_123',
    });

    const createRes = await fetch(`${await app.getUrl()}/api/v1/escrows`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
        'Idempotency-Key': '9d67f9ef-a86b-442b-8a65-9ad69c0d9477',
      },
      body: JSON.stringify({
        externalReference: 'ORDER-92831',
        amountMinor: '25000000',
        currency: 'AOA',
        buyerReference: '923000000',
        sellerReference: '924000000',
        description: 'Compra de iPhone 12 128GB usado',
        metadata: { category: 'electronics' },
        providerCode: 'SANDBOX_PSP',
      }),
    });

    expect(createRes.status).toBe(201);
    const escrow = await createRes.json();
    expect(escrow).toEqual(
      expect.objectContaining({
        id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
        status: EscrowStatus.PENDING_DEPOSIT,
        amountMinor: '25000000',
        currency: 'AOA',
      }),
    );

    const depositWebhookRes = await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-provider-event-id': 'evt_deposit_01',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717331445',
      },
      body: JSON.stringify({
        providerEventId: 'evt_deposit_01',
        providerCode: 'SANDBOX_PSP',
        partnerId: partnerBody.id,
        eventType: 'payment.deposit.confirmed',
        transactionId: escrow.id,
        paymentInstructionId: '57f4f930-75e4-4cf0-99ec-8e247237741a',
        instructionType: PaymentInstructionType.DEPOSIT,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'sandbox_deposit_9823479823',
        amountMinor: '25000000',
        currency: 'AOA',
        occurredAt: '2026-06-02T12:30:45.000Z',
        reason: 'Confirmacao de deposito recebida.',
      }),
    });

    expect(depositWebhookRes.status).toBe(201);

    const dispatchedRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/mark-dispatched`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
      body: JSON.stringify({
        reason: 'Mercadoria despachada.',
      }),
    });

    expect(dispatchedRes.status).toBe(201);

    const deliveredRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/mark-delivered`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
      body: JSON.stringify({
        reason: 'Mercadoria entregue.',
      }),
    });

    expect(deliveredRes.status).toBe(201);

    const releaseRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/request-release`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
        'Idempotency-Key': 'release-escrow-1',
      },
      body: JSON.stringify({
        provider: 'sandbox_psp',
      }),
    });

    expect(releaseRes.status).toBe(201);
    const releaseInstruction = await releaseRes.json();
    expect(releaseInstruction).toEqual(
      expect.objectContaining({
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.PENDING,
        providerCode: 'sandbox_psp',
      }),
    );

    const releaseWebhookRes = await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-provider-event-id': 'evt_release_01',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717332445',
      },
      body: JSON.stringify({
        providerEventId: 'evt_release_01',
        providerCode: 'SANDBOX_PSP',
        partnerId: partnerBody.id,
        eventType: 'payment.release.succeeded',
        transactionId: escrow.id,
        paymentInstructionId: releaseInstruction.id,
        instructionType: PaymentInstructionType.RELEASE,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'sandbox_release_9823479823',
        amountMinor: '25000000',
        currency: 'AOA',
        occurredAt: '2026-06-02T12:45:45.000Z',
        reason: 'Confirmacao de release recebida.',
      }),
    });

    expect(releaseWebhookRes.status).toBe(201);

    const finalEscrowRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}`, {
      headers: {
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
    });

    expect(finalEscrowRes.status).toBe(200);
    const finalEscrow = await finalEscrowRes.json();
    expect(finalEscrow).toEqual(
      expect.objectContaining({
        id: escrow.id,
        status: EscrowStatus.COMPLETED,
      }),
    );

    const instructionsRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/payment-instructions`, {
      headers: {
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
    });

    expect(instructionsRes.status).toBe(200);
    const instructions = await instructionsRes.json();
    expect(instructions).toHaveLength(2);
    expect(instructions[0]).toEqual(
      expect.objectContaining({
        type: PaymentInstructionType.DEPOSIT,
        status: PaymentInstructionStatus.SUCCEEDED,
      }),
    );
    expect(instructions[1]).toEqual(
      expect.objectContaining({
        type: PaymentInstructionType.RELEASE,
        status: PaymentInstructionStatus.SUCCEEDED,
      }),
    );

    const ledgerRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/ledger`, {
      headers: {
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
    });

    expect(ledgerRes.status).toBe(200);
    const ledger = await ledgerRes.json();
    expect(ledger).toHaveLength(4);
    expect(ledger).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ direction: LedgerDirection.DEBIT, accountType: LedgerAccountType.BUYER }),
        expect.objectContaining({ direction: LedgerDirection.CREDIT, accountType: LedgerAccountType.ESCROW_CONTROL }),
        expect.objectContaining({ direction: LedgerDirection.DEBIT, accountType: LedgerAccountType.ESCROW_CONTROL }),
        expect.objectContaining({ direction: LedgerDirection.CREDIT, accountType: LedgerAccountType.SELLER }),
      ]),
    );
  });

  it('deve fechar o ciclo de disputa com refund apos confirmacao do PSP', async () => {
    const partnerRes = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Aki',
        code: 'aki',
        webhookUrl: 'https://partner.co.ao/webhooks/arkhe',
        scopes: ['escrows:create', 'escrows:read', 'escrows:transition'],
        defaultProviderCode: 'SANDBOX_PSP',
      }),
    });

    const partnerBody = await partnerRes.json();

    const createRes = await fetch(`${await app.getUrl()}/api/v1/escrows`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
        'Idempotency-Key': '9d67f9ef-a86b-442b-8a65-9ad69c0d9478',
      },
      body: JSON.stringify({
        externalReference: 'ORDER-92832',
        amountMinor: '15000000',
        currency: 'AOA',
        buyerReference: '923000001',
        sellerReference: '924000001',
        description: 'Compra com disputa',
        metadata: { category: 'electronics' },
        providerCode: 'SANDBOX_PSP',
      }),
    });

    const escrow = await createRes.json();

    await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-provider-event-id': 'evt_deposit_02',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717331445',
      },
      body: JSON.stringify({
        providerEventId: 'evt_deposit_02',
        providerCode: 'SANDBOX_PSP',
        partnerId: partnerBody.id,
        eventType: 'payment.deposit.confirmed',
        transactionId: escrow.id,
        paymentInstructionId: '57f4f930-75e4-4cf0-99ec-8e247237741a',
        instructionType: PaymentInstructionType.DEPOSIT,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'sandbox_deposit_9823479824',
        amountMinor: '15000000',
        currency: 'AOA',
        occurredAt: '2026-06-02T12:30:45.000Z',
      }),
    });

    await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/mark-dispatched`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
      body: JSON.stringify({
        reason: 'Mercadoria despachada.',
      }),
    });

    await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/mark-delivered`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
      body: JSON.stringify({
        reason: 'Mercadoria entregue.',
      }),
    });

    const disputeRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/open-dispute`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
      body: JSON.stringify({
        category: 'ITEM_DAMAGED',
        reason: 'Item chegou danificado.',
        evidenceUrls: ['https://evidence.example/claim-photo-1.jpg'],
      }),
    });

    expect(disputeRes.status).toBe(201);

    const refundRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}/request-refund`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer partner-token',
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
        'Idempotency-Key': 'refund-escrow-1',
      },
      body: JSON.stringify({
        provider: 'sandbox_psp',
      }),
    });

    expect(refundRes.status).toBe(201);
    const refundInstruction = await refundRes.json();
    expect(refundInstruction).toEqual(
      expect.objectContaining({
        type: PaymentInstructionType.REFUND,
        status: PaymentInstructionStatus.PENDING,
      }),
    );

    await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': partnerBody.id,
        'x-provider-event-id': 'evt_refund_01',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717333445',
      },
      body: JSON.stringify({
        providerEventId: 'evt_refund_01',
        providerCode: 'SANDBOX_PSP',
        partnerId: partnerBody.id,
        eventType: 'payment.refund.succeeded',
        transactionId: escrow.id,
        paymentInstructionId: refundInstruction.id,
        instructionType: PaymentInstructionType.REFUND,
        instructionStatus: PaymentInstructionStatus.SUCCEEDED,
        providerReference: 'sandbox_refund_9823479823',
        amountMinor: '15000000',
        currency: 'AOA',
        occurredAt: '2026-06-02T13:10:45.000Z',
      }),
    });

    const finalEscrowRes = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrow.id}`, {
      headers: {
        'x-partner-id': partnerBody.id,
        'x-api-key': partnerBody.apiKey,
      },
    });

    const finalEscrow = await finalEscrowRes.json();
    expect(finalEscrow.status).toBe(EscrowStatus.REFUNDED);
  });
});
