import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashApiKey } from '../../../common/utils/api-key.util';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';
import { AdminSessionService } from './admin-session.service';

describe('AdminSessionService', () => {
  const buildService = (overrides?: Partial<Record<string, string>>) => {
    const base: Record<string, string> = {
      ADMIN_AUTH_USERNAME: 'admin',
      ADMIN_AUTH_PEPPER: 'pepper',
      ADMIN_AUTH_PASSWORD_HASH: hashApiKey('password_123', 'pepper'),
      ADMIN_AUTH_TOKEN_SECRET: 'token-secret',
      ADMIN_AUTH_SESSION_TTL_SECONDS: '900',
      ADMIN_AUTH_DEFAULT_ROLES: 'SUPER_ADMIN,PARTNER_ADMIN',
      ADMIN_AUTH_MFA_REQUIRED: 'false',
    };

    const config = { ...base, ...overrides };
    const configService = {
      get: jest.fn((key: string) => config[key]),
    } as unknown as ConfigService;

    const secretsProvider = {
      getSecret: jest.fn(async (_name: string) => {
        throw new Error('Segredo nao configurado.');
      }),
      signDigest: jest.fn(),
      verifySignature: jest.fn(),
    } as unknown as SecretsProvider;

    return new AdminSessionService(configService, secretsProvider);
  };

  it('deve validar credenciais e emitir sessao', async () => {
    const service = buildService();
    const roles = await service.validateLogin({
      username: 'admin',
      password: 'password_123',
    });

    const session = await service.issueSession({
      username: 'admin',
      roles,
    });

    expect(session.accessToken).toContain('.');
    expect(roles).toEqual(['SUPER_ADMIN', 'PARTNER_ADMIN']);
  });

  it('deve rejeitar password invalida', async () => {
    const service = buildService();
    await expect(
      service.validateLogin({
        username: 'admin',
        password: 'senha_errada',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('deve exigir MFA quando configurado', async () => {
    const service = buildService({
      ADMIN_AUTH_MFA_REQUIRED: 'true',
      ADMIN_AUTH_MFA_CODE_HASH: hashApiKey('123456', 'pepper'),
    });

    await expect(
      service.validateLogin({
        username: 'admin',
        password: 'password_123',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    await expect(
      service.validateLogin({
        username: 'admin',
        password: 'password_123',
        mfaCode: '123456',
      }),
    ).resolves.toEqual(['SUPER_ADMIN', 'PARTNER_ADMIN']);
  });
});
