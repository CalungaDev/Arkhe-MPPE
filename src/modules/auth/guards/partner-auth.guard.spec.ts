import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHash, createHmac } from 'crypto';
import { PartnerStatus } from '@prisma/client';
import { PartnerAuthGuard } from './partner-auth.guard';
import { ApiKeyService } from '../services/api-key.service';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';

type GuardTestContext = {
  guard: PartnerAuthGuard;
  prisma: jest.Mocked<Pick<PrismaService, '$transaction' | 'partner' | 'partnerApiKey' | 'auditLog'>>;
  auditService: jest.Mocked<Pick<AuditService, 'record'>>;
};

function createExecutionContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function createRequestSignature(input: {
  hmacSecret: string;
  method: string;
  path: string;
  timestamp: string;
  nonce: string;
  rawBody: Buffer;
}): string {
  const bodyHash = createHash('sha256').update(input.rawBody).digest('hex');
  const payload = [input.method.toUpperCase(), input.path, input.timestamp, input.nonce, bodyHash].join('\n');
  const hmac = createHmac('sha256', input.hmacSecret).update(payload).digest('hex');
  return `v1=${hmac}`;
}

function buildGuard(options?: {
  requestSignatureRequired?: boolean;
  nonceCreateErrorCode?: string;
  signatureFailureCount?: number;
  nodeEnv?: string;
  allowedIps?: string[];
  allowlistRequired?: string;
  requiredScopes?: string[];
}): GuardTestContext {
  const requestSignatureRequired = options?.requestSignatureRequired ?? true;

  const tx = {
    partnerRequestNonce: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockImplementation(async () => {
        if (options?.nonceCreateErrorCode) {
          const error = new Error('constraint error') as Error & { code?: string };
          error.code = options.nonceCreateErrorCode;
          throw error;
        }

        return { id: 'nonce-id' };
      }),
    },
  };

  const prisma = {
    partner: {
      findUnique: jest.fn().mockResolvedValue({
        id: '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        code: 'partner-critical',
        name: 'Partner Critical',
        status: PartnerStatus.ACTIVE,
        allowedIps: options?.allowedIps ?? [],
        signingSecret: 'encrypted-signing-secret',
      }),
    },
    partnerApiKey: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'api-key-id',
        keyHash: 'stored-hash',
        scopes: ['escrows:create'],
        notBefore: null,
        expiresAt: null,
        revokedAt: null,
        requestSignatureRequired,
      }),
      update: jest.fn().mockResolvedValue({ id: 'api-key-id' }),
    },
    auditLog: {
      count: jest.fn().mockResolvedValue(options?.signatureFailureCount ?? 0),
    },
    $transaction: jest.fn().mockImplementation(async (callback: (txClient: typeof tx) => Promise<unknown>) => callback(tx)),
  } as unknown as jest.Mocked<Pick<PrismaService, '$transaction' | 'partner' | 'partnerApiKey' | 'auditLog'>>;

  const apiKeyService = {
    verify: jest.fn().mockReturnValue(true),
  } as unknown as ApiKeyService;

  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(options?.requiredScopes ?? []),
  } as unknown as Reflector;

  const auditService = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<Pick<AuditService, 'record'>>;

  const configService = {
    get: jest.fn((key: string) => {
      const values: Record<string, string> = {
        PARTNER_REQUEST_SIGNATURE_TOLERANCE_SECONDS: '300',
        PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD: '2',
        PARTNER_SIGNATURE_FAILURE_ALERT_WINDOW_SECONDS: '300',
        NODE_ENV: options?.nodeEnv ?? 'development',
        PARTNER_IP_ALLOWLIST_REQUIRED: options?.allowlistRequired ?? 'true',
      };

      return values[key];
    }),
  } as unknown as ConfigService;

  const partnerWebhookSecretCryptoService = {
    decrypt: jest.fn().mockResolvedValue('test-signing-secret'),
  } as unknown as PartnerWebhookSecretCryptoService;

  const guard = new PartnerAuthGuard(
    prisma as unknown as PrismaService,
    apiKeyService,
    reflector,
    auditService as unknown as AuditService,
    configService,
    partnerWebhookSecretCryptoService,
  );

  return {
    guard,
    prisma,
    auditService,
  };
}

describe('PartnerAuthGuard', () => {
  it('deve bloquear parceiro sem allowlist em producao (fail-closed)', async () => {
    const { guard } = buildGuard({
      nodeEnv: 'production',
      allowedIps: [],
    });
    const apiKey = 'arkhe_live_123456abcdef_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000));

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-arkhe-timestamp': timestamp,
        'x-arkhe-nonce': 'nonce-1',
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody: Buffer.from('{"amountMinor":"1000"}'),
    });

    await expect(guard.canActivate(context)).rejects.toThrow('Parceiro sem allowlist de IP valida para operar em producao.');
  });

  it('deve rejeitar partnerId invalido antes de consultar Prisma', async () => {
    const { guard, prisma } = buildGuard();
    const context = createExecutionContext({
      headers: {
        'x-partner-id': 'not-a-uuid',
        'x-api-key': 'arkhe_live_123456abcdef_abcdefabcdefabcdefabcdef',
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody: Buffer.from('{}'),
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.partner.findUnique).not.toHaveBeenCalled();
  });

  it('deve rejeitar quando assinatura e obrigatoria e cabecalho x-arkhe-signature nao foi enviado', async () => {
    const { guard, auditService } = buildGuard();
    const apiKey = 'arkhe_live_123456abcdef_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000));

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-arkhe-timestamp': timestamp,
        'x-arkhe-nonce': 'nonce-1',
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody: Buffer.from('{"amountMinor":"1000"}'),
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(auditService.record).toHaveBeenCalledTimes(1);
    expect((auditService.record as jest.Mock).mock.calls[0][0].reason).toContain('Falha de assinatura');
  });

  it('deve autorizar com assinatura valida e nonce inedito', async () => {
    const { guard, auditService, prisma } = buildGuard();
    const apiKey = 'arkhe_live_abc123def456_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'nonce-unico-123';
    const rawBody = Buffer.from('{"amountMinor":"1000"}');
    const signature = createRequestSignature({
      hmacSecret: 'test-signing-secret',
      method: 'POST',
      path: '/api/v1/escrows',
      timestamp,
      nonce,
      rawBody,
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-arkhe-timestamp': timestamp,
        'x-arkhe-nonce': nonce,
        'x-arkhe-signature': signature,
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody,
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('deve rejeitar timestamp expirado em producao', async () => {
    const { guard } = buildGuard({
      nodeEnv: 'production',
      allowedIps: ['127.0.0.1'],
    });
    const apiKey = 'arkhe_live_abc123def456_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000) - 600);
    const nonce = 'nonce-expirado-1';
    const rawBody = Buffer.from('{"amountMinor":"1000"}');
    const signature = createRequestSignature({
      hmacSecret: 'test-signing-secret',
      method: 'POST',
      path: '/api/v1/escrows',
      timestamp,
      nonce,
      rawBody,
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-timestamp': timestamp,
        'x-nonce': nonce,
        'x-signature': signature,
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody,
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('deve rejeitar assinatura invalida em producao', async () => {
    const { guard } = buildGuard({
      nodeEnv: 'production',
      allowedIps: ['127.0.0.1'],
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': 'arkhe_live_abcdef123456_abcdefabcdefabcdefabcdef',
        'x-timestamp': String(Math.floor(Date.now() / 1000)),
        'x-nonce': 'nonce-invalido-1',
        'x-signature': 'v1=deadbeef',
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody: Buffer.from('{"amountMinor":"1000"}'),
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('deve rejeitar IP fora da allowlist em producao', async () => {
    const { guard } = buildGuard({
      nodeEnv: 'production',
      allowedIps: ['10.0.0.10'],
    });

    const apiKey = 'arkhe_live_ffff1111aaaa_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'nonce-ip-1';
    const rawBody = Buffer.from('{"amountMinor":"1000"}');
    const signature = createRequestSignature({
      hmacSecret: 'test-signing-secret',
      method: 'POST',
      path: '/api/v1/escrows',
      timestamp,
      nonce,
      rawBody,
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-timestamp': timestamp,
        'x-nonce': nonce,
        'x-signature': signature,
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody,
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deve rejeitar quando o scope requerido nao foi concedido', async () => {
    const { guard } = buildGuard({
      requiredScopes: ['escrows:transition'],
      requestSignatureRequired: false,
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': 'arkhe_live_ffff1111aaaa_abcdefabcdefabcdefabcdef',
      },
      method: 'GET',
      path: '/api/v1/escrows/esc_123/payment-instructions/pi_123',
      originalUrl: '/api/v1/escrows/esc_123/payment-instructions/pi_123',
      ip: '127.0.0.1',
      rawBody: Buffer.from(''),
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deve rejeitar replay quando nonce ja foi usado para o parceiro', async () => {
    const { guard, auditService } = buildGuard({
      nonceCreateErrorCode: 'P2002',
      signatureFailureCount: 2,
    });

    const apiKey = 'arkhe_live_ffff1111aaaa_abcdefabcdefabcdefabcdef';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'nonce-repetido-1';
    const rawBody = Buffer.from('{"amountMinor":"1000"}');
    const signature = createRequestSignature({
      hmacSecret: 'test-signing-secret',
      method: 'POST',
      path: '/api/v1/escrows',
      timestamp,
      nonce,
      rawBody,
    });

    const context = createExecutionContext({
      headers: {
        'x-partner-id': '7d3a1e75-3f28-4a6b-9d79-544302af0824',
        'x-api-key': apiKey,
        'x-arkhe-timestamp': timestamp,
        'x-arkhe-nonce': nonce,
        'x-arkhe-signature': signature,
      },
      method: 'POST',
      path: '/api/v1/escrows',
      originalUrl: '/api/v1/escrows',
      ip: '127.0.0.1',
      rawBody,
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(auditService.record).toHaveBeenCalledTimes(1);
    expect((auditService.record as jest.Mock).mock.calls[0][0].reason).toContain('nonce');
  });
});
