import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { AdminSessionService } from '../../auth/services/admin-session.service';
import { PartnersService } from '../application/partners.service';
import { PartnersController } from './partners.controller';

describe('PartnersController', () => {
  let app: INestApplication;
  const adminSessionService = {
    verifySession: jest.fn(),
  };
  const partnersService = {
    createPartner: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [PartnersController],
      providers: [
        AdminAuthGuard,
        Reflector,
        {
          provide: AdminSessionService,
          useValue: adminSessionService,
        },
        {
          provide: PartnersService,
          useValue: partnersService,
        },
      ],
    }).compile();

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
    await app.close();
  });

  it('deve bloquear criacao de parceiro sem bearer token', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Partner One',
        code: 'partner-one',
        defaultProviderCode: 'SANDBOX_PSP',
      }),
    });

    expect(res.status).toBe(401);
    expect(partnersService.createPartner).not.toHaveBeenCalled();
  });

  it('deve permitir criacao de parceiro para admin autorizado', async () => {
    adminSessionService.verifySession.mockResolvedValue({
      sub: 'admin',
      roles: ['SUPER_ADMIN'],
      jti: 'session-1',
      exp: Math.floor(Date.now() / 1000) + 900,
    });
    partnersService.createPartner.mockResolvedValue({
      id: '0a1c6e4e-5828-4db8-a4bf-b7e4e3049468',
      code: 'partner-one',
      apiKey: 'arkhe_pk_test',
    });

    const payload = {
      name: 'Partner One',
      code: 'partner-one',
      webhookUrl: 'https://partner.local/webhooks/arkhe',
      allowedIps: ['203.0.113.10'],
      scopes: ['escrows:create', 'escrows:read'],
      requestSignatureRequired: true,
      defaultProviderCode: 'SANDBOX_PSP',
    };

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-admin-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual({
      id: '0a1c6e4e-5828-4db8-a4bf-b7e4e3049468',
      code: 'partner-one',
      apiKey: 'arkhe_pk_test',
    });
    expect(partnersService.createPartner).toHaveBeenCalledWith(payload);
  });

  it('deve rejeitar admin sem role suficiente', async () => {
    adminSessionService.verifySession.mockResolvedValue({
      sub: 'auditor',
      roles: ['AUDITOR'],
      jti: 'session-2',
      exp: Math.floor(Date.now() / 1000) + 900,
    });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer auditor-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Partner One',
        code: 'partner-one',
        defaultProviderCode: 'SANDBOX_PSP',
      }),
    });

    expect(res.status).toBe(403);
    expect(partnersService.createPartner).not.toHaveBeenCalled();
  });

  it('deve rejeitar dto invalido antes de chamar o service', async () => {
    adminSessionService.verifySession.mockResolvedValue({
      sub: 'admin',
      roles: ['SUPER_ADMIN'],
      jti: 'session-3',
      exp: Math.floor(Date.now() / 1000) + 900,
    });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/partners`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-admin-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Partner One',
        code: 'partner-one',
        defaultProviderCode: 'sandbox_psp',
      }),
    });

    expect(res.status).toBe(400);
    expect(partnersService.createPartner).not.toHaveBeenCalled();
  });
});
