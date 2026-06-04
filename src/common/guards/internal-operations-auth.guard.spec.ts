import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InternalOperationsAuthGuard } from './internal-operations-auth.guard';

function createContext(
  headers: Record<string, string | undefined>,
  ip = '127.0.0.1',
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers,
        ip,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('InternalOperationsAuthGuard', () => {
  function buildGuard(config: Record<string, string>) {
    const configService = {
      get: jest.fn((key: string) => config[key]),
    } as unknown as ConfigService;

    return new InternalOperationsAuthGuard(configService);
  }

  it('deve rejeitar acesso sem chave interna', () => {
    const guard = buildGuard({
      OPS_INTERNAL_API_KEY: 'internal-secret-key-1234567890',
    });

    expect(() => guard.canActivate(createContext({}))).toThrow(UnauthorizedException);
  });

  it('deve aceitar acesso com chave interna valida', () => {
    const guard = buildGuard({
      OPS_INTERNAL_API_KEY: 'internal-secret-key-1234567890',
      OPS_INTERNAL_IP_ALLOWLIST: '127.0.0.1',
    });

    expect(
      guard.canActivate(
        createContext({
          'x-internal-api-key': 'internal-secret-key-1234567890',
        }),
      ),
    ).toBe(true);
  });

  it('deve rejeitar origem fora da allowlist interna', () => {
    const guard = buildGuard({
      OPS_INTERNAL_API_KEY: 'internal-secret-key-1234567890',
      OPS_INTERNAL_IP_ALLOWLIST: '10.0.0.0/24',
      NODE_ENV: 'production',
    });

    expect(() =>
      guard.canActivate(
        createContext({
          'x-internal-api-key': 'internal-secret-key-1234567890',
        }, '10.0.1.10'),
      ),
    ).toThrow(ForbiddenException);
  });
});
