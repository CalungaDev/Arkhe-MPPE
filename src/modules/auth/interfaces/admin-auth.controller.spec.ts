import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthController } from './admin-auth.controller';
import { AdminSessionService } from '../services/admin-session.service';
import { AdminLoginThrottlerGuard } from '../guards/admin-login-throttler.guard';
class AllowAdminLogin implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}


describe('AdminAuthController', () => {
  let app: INestApplication;
  const adminSessionService = {
    validateLogin: jest.fn(),
    issueSession: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminAuthController],
      providers: [
        {
          provide: AdminSessionService,
          useValue: adminSessionService,
        },
      ],
    })
      .overrideGuard(AdminLoginThrottlerGuard)
      .useValue(new AllowAdminLogin())
      .compile();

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

  it('deve autenticar admin e retornar bearer token', async () => {
    adminSessionService.validateLogin.mockResolvedValue(['SUPER_ADMIN']);
    adminSessionService.issueSession.mockResolvedValue({
      accessToken: 'admin-token',
      expiresAt: new Date('2026-06-02T12:00:00.000Z'),
    });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'AdminPass#123',
      }),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual({
      tokenType: 'Bearer',
      accessToken: 'admin-token',
      expiresAt: '2026-06-02T12:00:00.000Z',
      roles: ['SUPER_ADMIN'],
    });
    expect(adminSessionService.validateLogin).toHaveBeenCalledWith({
      username: 'admin',
      password: 'AdminPass#123',
      mfaCode: undefined,
    });
    expect(adminSessionService.issueSession).toHaveBeenCalledWith({
      username: 'admin',
      roles: ['SUPER_ADMIN'],
    });
  });

  it('deve rejeitar payload invalido antes de chamar o service', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        username: 'ad',
        password: '123',
      }),
    });

    expect(res.status).toBe(400);
    expect(adminSessionService.validateLogin).not.toHaveBeenCalled();
    expect(adminSessionService.issueSession).not.toHaveBeenCalled();
  });
});
