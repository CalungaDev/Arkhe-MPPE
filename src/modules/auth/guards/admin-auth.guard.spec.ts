import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminSessionService } from '../services/admin-session.service';

describe('AdminAuthGuard', () => {
  const createContext = (authorization?: string): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: {
            authorization,
          },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as unknown as ExecutionContext;

  it('deve rejeitar sem bearer token', async () => {
    const reflector = {
      getAllAndOverride: jest.fn(() => []),
    } as unknown as Reflector;
    const adminSessionService = {
      verifySession: jest.fn(),
    } as unknown as AdminSessionService;

    const guard = new AdminAuthGuard(adminSessionService, reflector);
    await expect(guard.canActivate(createContext(undefined))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('deve rejeitar quando role obrigatoria nao estiver presente', async () => {
    const reflector = {
      getAllAndOverride: jest.fn(() => ['SUPER_ADMIN']),
    } as unknown as Reflector;
    const adminSessionService = {
      verifySession: jest.fn(async () => ({
        sub: 'admin',
        roles: ['AUDITOR'],
        iat: 0,
        exp: Math.floor(Date.now() / 1000) + 3600,
        jti: 'session-1',
      })),
    } as unknown as AdminSessionService;

    const guard = new AdminAuthGuard(adminSessionService, reflector);
    await expect(guard.canActivate(createContext('Bearer token'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deve autorizar com role adequada', async () => {
    const reflector = {
      getAllAndOverride: jest.fn(() => ['SUPER_ADMIN']),
    } as unknown as Reflector;
    const adminSessionService = {
      verifySession: jest.fn(async () => ({
        sub: 'admin',
        roles: ['SUPER_ADMIN'],
        iat: 0,
        exp: Math.floor(Date.now() / 1000) + 3600,
        jti: 'session-1',
      })),
    } as unknown as AdminSessionService;

    const guard = new AdminAuthGuard(adminSessionService, reflector);
    await expect(guard.canActivate(createContext('Bearer token'))).resolves.toBe(true);
  });
});
