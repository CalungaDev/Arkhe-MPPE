import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuditActorType, EscrowStatus, PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { EscrowController } from './escrow.controller';
import { CreateEscrowUseCase } from '../application/use-cases/create-escrow.use-case';
import { RequestRefundUseCase } from '../application/use-cases/request-refund.use-case';
import { RequestReleaseUseCase } from '../application/use-cases/request-release.use-case';
import { TransitionEscrowStatusUseCase } from '../application/use-cases/transition-escrow-status.use-case';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { PartnerAuthGuard } from '../../auth/guards/partner-auth.guard';
import { PartnerPreAuthThrottlerGuard } from '../../auth/guards/partner-preauth-throttler.guard';
import { PartnerThrottlerGuard } from '../../auth/guards/partner-throttler.guard';
import { LedgerVerificationService } from '../../ledger/application/ledger-verification.service';

class AllowPartnerPreAuthGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

class AllowPartnerAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      partner?: {
        id: string;
        code: string;
        name: string;
        status: PartnerStatus;
        apiKeyScopes: string[];
      };
    }>();

    request.partner = {
      id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      code: 'partner-one',
      name: 'Partner One',
      status: PartnerStatus.ACTIVE,
      apiKeyScopes: ['*'],
    };

    return true;
  }
}

class AllowPartnerQuotaGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('EscrowController', () => {
  let app: INestApplication;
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
    findPaymentInstructionForPartner: jest.fn(),
    listLedgerEntriesForPartner: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [EscrowController],
      providers: [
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
          provide: LedgerVerificationService,
          useValue: {
            verifyTransaction: jest.fn().mockResolvedValue({ isValid: true, totalEntries: 0 }),
            verifyRecentTransactions: jest.fn().mockResolvedValue({ scanned: 0, valid: 0, corrupted: 0, errors: [] }),
          },
        },
      ],
    })
      .overrideGuard(PartnerPreAuthThrottlerGuard)
      .useValue(new AllowPartnerPreAuthGuard())
      .overrideGuard(PartnerAuthGuard)
      .useValue(new AllowPartnerAuthGuard())
      .overrideGuard(PartnerThrottlerGuard)
      .useValue(new AllowPartnerQuotaGuard());

    const moduleRef = await testingModule.compile();

    app = moduleRef.createNestApplication();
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
    if (app) {
      await app.close();
    }
  });

  it('deve criar escrow e propagar partner, idempotency key e contexto', async () => {
    createEscrowUseCase.execute.mockResolvedValue({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      externalReference: 'ORDER-92831',
      amountMinor: 25000000n,
      currency: 'AOA',
      status: EscrowStatus.PENDING_DEPOSIT,
      version: 1,
      buyerReference: '923000000',
      sellerReference: '924000000',
      metadata: { escrowStrategy: 'STANDARD' },
      createdAt: new Date('2026-06-02T10:00:00.000Z'),
      updatedAt: new Date('2026-06-02T10:00:00.000Z'),
    });

    const payload = {
      externalReference: 'ORDER-92831',
      amountMinor: '25000000',
      currency: 'AOA',
      buyerReference: '923000000',
      sellerReference: '924000000',
      description: 'Compra de iPhone 12',
      metadata: { category: 'electronics' },
      providerCode: 'SANDBOX_PSP',
    };

    const res = await fetch(`${await app.getUrl()}/api/v1/escrows`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': '9d67f9ef-a86b-442b-8a65-9ad69c0d9477',
        'user-agent': 'jest-test',
        'x-request-id': 'req-create-1',
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      externalReference: 'ORDER-92831',
      amountMinor: '25000000',
      currency: 'AOA',
      status: EscrowStatus.PENDING_DEPOSIT,
      version: 1,
      buyerReference: '923000000',
      sellerReference: '924000000',
      escrowStrategy: 'STANDARD',
      createdAt: '2026-06-02T10:00:00.000Z',
      updatedAt: '2026-06-02T10:00:00.000Z',
    });
    expect(createEscrowUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        code: 'partner-one',
      }),
      payload,
      '9d67f9ef-a86b-442b-8a65-9ad69c0d9477',
      expect.objectContaining({
        userAgent: 'jest-test',
        requestId: 'req-create-1',
      }),
    );
  });

  it('deve rejeitar create escrow com payload invalido', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/escrows`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'idem-1',
      },
      body: JSON.stringify({
        amountMinor: '0',
        currency: 'aoa',
        buyerReference: '92',
        sellerReference: '924000000',
      }),
    });

    expect(res.status).toBe(400);
    expect(createEscrowUseCase.execute).not.toHaveBeenCalled();
  });

  it('deve usar a rota request-release e encaminhar source explicito', async () => {
    requestReleaseUseCase.execute.mockResolvedValue({
      id: 'fc97f803-a5f1-437c-a48b-1da4b97d7ce1',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      type: PaymentInstructionType.RELEASE,
      amountMinor: 25000000n,
      currency: 'AOA',
      status: PaymentInstructionStatus.PENDING,
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'release-idem-1',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date('2026-06-02T10:05:00.000Z'),
      updatedAt: new Date('2026-06-02T10:05:00.000Z'),
    });

    const escrowId = '5261c1db-14cc-46cd-b13c-48f4c261dc63';
    const res = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrowId}/request-release`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'release-idem-1',
      },
      body: JSON.stringify({
        provider: 'sandbox_psp',
      }),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual({
      id: 'fc97f803-a5f1-437c-a48b-1da4b97d7ce1',
      transactionId: escrowId,
      type: PaymentInstructionType.RELEASE,
      amountMinor: '25000000',
      currency: 'AOA',
      status: PaymentInstructionStatus.PENDING,
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'release-idem-1',
      createdAt: '2026-06-02T10:05:00.000Z',
      updatedAt: '2026-06-02T10:05:00.000Z',
      failureCode: null,
      failureMessage: null,
    });
    expect(requestReleaseUseCase.execute).toHaveBeenCalledWith({
      partner: expect.objectContaining({
        id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      }),
      transactionId: escrowId,
      idempotencyKey: 'release-idem-1',
      provider: 'sandbox_psp',
      source: 'PARTNER_REQUEST_RELEASE',
    });
  });

  it('deve retornar uma payment instruction unica para o escrow do parceiro autenticado', async () => {
    escrowRepository.findByIdForPartner.mockResolvedValue({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
    });
    escrowRepository.findPaymentInstructionForPartner.mockResolvedValue({
      id: '57f4f930-75e4-4cf0-99ec-8e247237741a',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      type: PaymentInstructionType.DEPOSIT,
      amountMinor: 50000n,
      currency: 'AOA',
      status: PaymentInstructionStatus.PENDING,
      providerCode: 'sandbox',
      providerReference: 'psp_ref_123',
      idempotencyKey: 'pi-idem-1',
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
      updatedAt: new Date('2026-01-01T10:05:00.000Z'),
      failureCode: null,
      failureMessage: null,
    });

    const res = await fetch(
      `${await app.getUrl()}/api/v1/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/payment-instructions/57f4f930-75e4-4cf0-99ec-8e247237741a`,
      {
        headers: {
          'x-partner-id': '8d10b927-5aed-4695-8c98-db76efe17f9c',
          'x-api-key': 'api-key',
        },
      },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: '57f4f930-75e4-4cf0-99ec-8e247237741a',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      type: PaymentInstructionType.DEPOSIT,
      amountMinor: '50000',
      currency: 'AOA',
      status: PaymentInstructionStatus.PENDING,
      providerCode: 'sandbox',
      providerReference: 'psp_ref_123',
      idempotencyKey: 'pi-idem-1',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:05:00.000Z',
      failureCode: null,
      failureMessage: null,
    });
  });

  it('deve retornar 404 quando a payment instruction unica nao pertence ao escrow acessivel', async () => {
    escrowRepository.findByIdForPartner.mockResolvedValue({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
    });
    escrowRepository.findPaymentInstructionForPartner.mockResolvedValue(null);

    const res = await fetch(
      `${await app.getUrl()}/api/v1/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/payment-instructions/57f4f930-75e4-4cf0-99ec-8e247237741a`,
      {
        headers: {
          'x-partner-id': '8d10b927-5aed-4695-8c98-db76efe17f9c',
          'x-api-key': 'api-key',
        },
      },
    );

    expect(res.status).toBe(404);
  });

  it('deve retornar 404 quando o escrow nao pertence ao parceiro autenticado', async () => {
    escrowRepository.findByIdForPartner.mockResolvedValue(null);

    const res = await fetch(
      `${await app.getUrl()}/api/v1/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/payment-instructions/57f4f930-75e4-4cf0-99ec-8e247237741a`,
      {
        headers: {
          'x-partner-id': '8d10b927-5aed-4695-8c98-db76efe17f9c',
          'x-api-key': 'api-key',
        },
      },
    );

    expect(res.status).toBe(404);
    expect(escrowRepository.findPaymentInstructionForPartner).not.toHaveBeenCalled();
  });

  it('deve retornar 404 para a rota legacy release-payment', async () => {
    const escrowId = '5261c1db-14cc-46cd-b13c-48f4c261dc63';
    const res = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrowId}/release-payment`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(404);
  });

  it('deve encaminhar mark-delivered com actor e contexto corretos', async () => {
    transitionEscrowStatusUseCase.execute.mockResolvedValue({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      externalReference: 'ORDER-92831',
      amountMinor: 25000000n,
      currency: 'AOA',
      status: EscrowStatus.DELIVERED,
      version: 3,
      buyerReference: '923000000',
      sellerReference: '924000000',
      metadata: { escrowStrategy: 'PHYSICAL_OTP' },
      createdAt: new Date('2026-06-02T10:00:00.000Z'),
      updatedAt: new Date('2026-06-02T10:06:00.000Z'),
    });

    const escrowId = '5261c1db-14cc-46cd-b13c-48f4c261dc63';
    const res = await fetch(`${await app.getUrl()}/api/v1/escrows/${escrowId}/mark-delivered`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'jest-test',
        'x-request-id': 'req-delivered-1',
      },
      body: JSON.stringify({
        reason: 'Mercadoria entregue ao comprador.',
        deliveryOtp: '482913',
      }),
    });

    expect(res.status).toBe(201);
    expect(transitionEscrowStatusUseCase.execute).toHaveBeenCalledWith({
      partner: expect.objectContaining({
        id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      }),
      transactionId: escrowId,
      toStatus: EscrowStatus.DELIVERED,
      deliveryOtp: '482913',
      actorType: AuditActorType.PARTNER,
      actorId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      reason: 'Mercadoria entregue ao comprador.',
      source: 'PARTNER_OPERATION',
      context: expect.objectContaining({
        userAgent: 'jest-test',
        requestId: 'req-delivered-1',
      }),
    });
  });
});
