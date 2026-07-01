import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LedgerVerificationService } from '../../ledger/application/ledger-verification.service';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { ResolveDisputeUseCase } from '../application/use-cases/resolve-dispute.use-case';
import { ResetDeliveryOtpLockUseCase } from '../application/use-cases/reset-delivery-otp-lock.use-case';
import { EscrowAdminController } from './escrow-admin.controller';

class AllowAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ admin?: { username: string } }>();
    request.admin = { username: 'ops-admin' };
    return true;
  }
}

describe('EscrowAdminController', () => {
  let app: INestApplication;
  const resolveDisputeUseCase = { execute: jest.fn() };
  const resetDeliveryOtpLockUseCase = { execute: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [EscrowAdminController],
      providers: [
        { provide: ResolveDisputeUseCase, useValue: resolveDisputeUseCase },
        { provide: ResetDeliveryOtpLockUseCase, useValue: resetDeliveryOtpLockUseCase },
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
      .useValue(new AllowAdminGuard());

    const moduleRef = await testingModule.compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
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

  it('deve resolver disputa com contexto administrativo', async () => {
    resolveDisputeUseCase.execute.mockResolvedValue({
      id: 'fc97f803-a5f1-437c-a48b-1da4b97d7ce1',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      type: 'REFUND',
      amountMinor: 25000000n,
      currency: 'AOA',
      status: 'PENDING',
      providerCode: 'SANDBOX_PSP',
      providerReference: null,
      idempotencyKey: 'dispute-idem-1',
      failureCode: null,
      failureMessage: null,
      createdAt: new Date('2026-06-02T10:05:00.000Z'),
      updatedAt: new Date('2026-06-02T10:05:00.000Z'),
    });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/resolve-dispute`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
        'idempotency-key': 'dispute-idem-1',
        'user-agent': 'jest-test',
        'x-request-id': 'req-dispute-1',
      },
      body: JSON.stringify({
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        resolution: 'REFUND',
        decisionSummary: 'Evidencias validas; reembolso aprovado.',
      }),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual(
      expect.objectContaining({
        id: 'fc97f803-a5f1-437c-a48b-1da4b97d7ce1',
        transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      }),
    );
    expect(resolveDisputeUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
        resolution: 'REFUND',
        idempotencyKey: 'dispute-idem-1',
        actorId: 'ops-admin',
        context: expect.objectContaining({
          userAgent: 'jest-test',
          requestId: 'req-dispute-1',
        }),
      }),
    );
  });

  it('deve resetar bloqueio de OTP administrativo', async () => {
    resetDeliveryOtpLockUseCase.execute.mockResolvedValue({
      id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      status: 'DELIVERED',
      metadata: { deliveryOtpAttemptCount: 0 },
    });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/reset-delivery-otp-lock`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
        'user-agent': 'jest-test',
        'x-request-id': 'req-reset-1',
      },
      body: JSON.stringify({
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        reason: 'Reset administrativo.',
      }),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual(
      expect.objectContaining({
        id: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        status: 'DELIVERED',
      }),
    );
    expect(resetDeliveryOtpLockUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
        actorId: 'ops-admin',
        reason: 'Reset administrativo.',
        context: expect.objectContaining({
          userAgent: 'jest-test',
          requestId: 'req-reset-1',
        }),
      }),
    );
  });

  it('deve rejeitar payload invalido', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/admin/escrows/5261c1db-14cc-46cd-b13c-48f4c261dc63/resolve-dispute`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        partnerId: 'not-a-uuid',
        resolution: 'REFUND',
        decisionSummary: 'ok',
      }),
    });

    expect(res.status).toBe(400);
    expect(resolveDisputeUseCase.execute).not.toHaveBeenCalled();
  });
});

