import { ConfigService } from '@nestjs/config';
import { ProductionSafetyService } from './production-safety.service';

describe('ProductionSafetyService', () => {
  function createService(
    config: Record<string, string>,
    options?: {
      providers?: string[];
      partnerDefaults?: string[];
      activePartnerAllowlists?: string[][];
      signingSecrets?: Array<string | null>;
      activeApiKeys?: Array<{ partnerId: string; requestSignatureRequired: boolean }>;
      registeredProviders?: string[];
    },
  ) {
    const mergedConfig: Record<string, string> = {
      ...config,
      ...(config.NODE_ENV?.trim().toLowerCase() === 'production' && config.OPS_INTERNAL_API_KEY === undefined
        ? { OPS_INTERNAL_API_KEY: 'prod-internal-ops-key-0123456789abcdef' }
        : {}),
      ...(config.NODE_ENV?.trim().toLowerCase() === 'production' && config.OPS_INTERNAL_IP_ALLOWLIST === undefined
        ? { OPS_INTERNAL_IP_ALLOWLIST: '127.0.0.1' }
        : {}),
      ...(config.NODE_ENV?.trim().toLowerCase() === 'production' && config.SECRETS_PROVIDER === undefined
        ? { SECRETS_PROVIDER: 'local' }
        : {}),
      ...(config.NODE_ENV?.trim().toLowerCase() === 'production' && config.ALLOW_LOCAL_SECRETS_IN_PRODUCTION === undefined
        ? { ALLOW_LOCAL_SECRETS_IN_PRODUCTION: 'true' }
        : {}),
    };

    const configService = {
      get: jest.fn((key: string) => mergedConfig[key]),
    } as unknown as ConfigService;

    const activeProviders = options?.providers ?? [];
    const partnerDefaults = options?.partnerDefaults ?? [];
    const activePartnerAllowlists = options?.activePartnerAllowlists ?? [['127.0.0.1']];
    const signingSecrets = options?.signingSecrets ?? ['encrypted-signing-secret'];
    const activeApiKeys = options?.activeApiKeys ?? [
      {
        partnerId: 'partner-1',
        requestSignatureRequired: true,
      },
    ];
    const registeredProviders = options?.registeredProviders ?? activeProviders;

    const prisma = {
      partnerApiKey: {
        findMany: jest.fn(async (input?: { where?: { requestSignatureRequired?: boolean } }) => {
          const shouldReturnInsecureOnly = input?.where?.requestSignatureRequired === false;
          const items = shouldReturnInsecureOnly
            ? activeApiKeys.filter((apiKey) => apiKey.requestSignatureRequired === false)
            : activeApiKeys;

          return items.map((apiKey, index) => ({
            id: `api-key-${index + 1}`,
            partnerId: apiKey.partnerId,
            requestSignatureRequired: apiKey.requestSignatureRequired,
          }));
        }),
      },
      partner: {
        findMany: jest.fn(async () => {
          const total = Math.max(activePartnerAllowlists.length, partnerDefaults.length, signingSecrets.length, 1);
          return Array.from({ length: total }, (_value, index) => ({
            id: `partner-${index + 1}`,
            allowedIps: activePartnerAllowlists[index] ?? ['127.0.0.1'],
            signingSecret: signingSecrets[index] ?? signingSecrets[signingSecrets.length - 1] ?? null,
            defaultProviderCode: partnerDefaults[index] ?? null,
            status: 'ACTIVE',
          }));
        }),
      },
      partnerPaymentProvider: {
        findMany: jest.fn(async () =>
          activeProviders.map((providerCode) => ({ providerCode, partnerId: 'partner-1' })),
        ),
      },
    };

    const paymentProviderRegistry = {
      listProviderCodes: jest.fn(() => registeredProviders),
    };

    return new ProductionSafetyService(
      configService,
      prisma as never,
      paymentProviderRegistry as never,
    );
  }

  it('deve falhar quando sandbox tools estao ativadas em producao', async () => {
    const service = createService({
      NODE_ENV: 'production',
      SANDBOX_TOOLS_ENABLED: 'true',
    });

    await expect(service.onModuleInit()).rejects.toThrow(
      'Configuracao insegura: SANDBOX_TOOLS_ENABLED nao pode estar ativo em producao.',
    );
  });

  it('deve falhar quando api docs estao expostas em producao sem override', async () => {
    const service = createService({
      NODE_ENV: 'production',
      ENABLE_API_DOCS: 'true',
      DATABASE_URL: 'postgresql://db.internal/arkhe',
      REDIS_URL: 'redis://redis.internal:6379',
      ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
      ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
      PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
    });

    await expect(service.onModuleInit()).rejects.toThrow(
      'Configuracao insegura: ENABLE_API_DOCS nao pode estar ativo em producao.',
    );
  });

  it('deve falhar quando database ou redis apontam para localhost em producao', async () => {
    const service = createService({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://localhost:5432/arkhe',
      REDIS_HOST: '127.0.0.1',
      API_KEY_PEPPER: '12345678901234567890123456789012',
      ADMIN_AUTH_TOKEN_SECRET: '12345678901234567890123456789012',
      PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY: '12345678901234567890123456789012',
    });

    await expect(service.onModuleInit()).rejects.toThrow(
      'Configuracao insegura: DATABASE_URL apontando para localhost nao e permitido em producao.',
    );
  });

  it('deve falhar quando secrets locais sao usados em producao sem opt-in explicito', async () => {
    const service = createService({
      NODE_ENV: 'production',
      SECRETS_PROVIDER: 'local',
      ALLOW_LOCAL_SECRETS_IN_PRODUCTION: 'false',
      DATABASE_URL: 'postgresql://db.internal/arkhe',
      REDIS_URL: 'redis://redis.internal:6379',
      API_KEY_PEPPER: '12345678901234567890123456789012',
      ADMIN_AUTH_TOKEN_SECRET: '12345678901234567890123456789012',
      PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY: '12345678901234567890123456789012',
      OPS_INTERNAL_API_KEY: '12345678901234567890123456789012',
      AUDIT_EXPORT_STORAGE: 'worm-local',
      AUDIT_SIGNING_PROVIDER: 'kms',
      AUDIT_EXPORT_AUTO_ENABLED: 'true',
    });

    await expect(service.onModuleInit()).rejects.toThrow('SECRETS_PROVIDER=local exige');
  });

  it('deve falhar quando PAYMENT_MODE=production usa sandbox provider ativo', async () => {
    const service = createService(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db.internal/arkhe',
        REDIS_URL: 'redis://redis.internal:6379',
        ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
        ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
        PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
        PAYMENT_MODE: 'production',
        AUDIT_EXPORT_STORAGE: 'worm-local',
        AUDIT_SIGNING_PROVIDER: 'kms',
        AUDIT_EXPORT_AUTO_ENABLED: 'true',
      },
      {
        providers: ['SANDBOX_PSP'],
        registeredProviders: ['SANDBOX_PSP'],
      },
    );

    await expect(service.onModuleInit()).rejects.toThrow('usa provider sandbox');
  });

  it('deve falhar quando existe chave ativa sem assinatura obrigatoria em producao', async () => {
    const service = createService(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db.internal/arkhe',
        REDIS_URL: 'redis://redis.internal:6379',
        ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
        ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
        PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
        AUDIT_EXPORT_STORAGE: 'worm-local',
        AUDIT_SIGNING_PROVIDER: 'kms',
        AUDIT_EXPORT_AUTO_ENABLED: 'true',
      },
      {
        activeApiKeys: [
          {
            partnerId: 'partner-1',
            requestSignatureRequired: false,
          },
        ],
      },
    );

    await expect(service.onModuleInit()).rejects.toThrow('chave ativa sem assinatura obrigatoria');
  });

  it('deve falhar quando parceiro ativo nao possui allowlist em producao', async () => {
    const service = createService(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db.internal/arkhe',
        REDIS_URL: 'redis://redis.internal:6379',
        ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
        ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
        PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
        AUDIT_EXPORT_STORAGE: 'worm-local',
        AUDIT_SIGNING_PROVIDER: 'kms',
        AUDIT_EXPORT_AUTO_ENABLED: 'true',
      },
      {
        activePartnerAllowlists: [[]],
      },
    );

    await expect(service.onModuleInit()).rejects.toThrow('sem allowlist de IP');
  });

  it('deve falhar quando parceiro ativo nao possui signingSecret em producao', async () => {
    const service = createService(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db.internal/arkhe',
        REDIS_URL: 'redis://redis.internal:6379',
        ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
        ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
        PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
        AUDIT_EXPORT_STORAGE: 'worm-local',
        AUDIT_SIGNING_PROVIDER: 'kms',
        AUDIT_EXPORT_AUTO_ENABLED: 'true',
      },
      {
        signingSecrets: [null],
      },
    );

    await expect(service.onModuleInit()).rejects.toThrow('sem signingSecret');
  });

  it('deve falhar quando allowlist interna de IP ausente em producao', async () => {
    const service = createService({
      NODE_ENV: 'production',
      OPS_INTERNAL_IP_ALLOWLIST: '',
      DATABASE_URL: 'postgresql://db.internal/arkhe',
      REDIS_URL: 'redis://redis.internal:6379',
      ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
      ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
      PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
      AUDIT_EXPORT_STORAGE: 'worm-local',
      AUDIT_SIGNING_PROVIDER: 'kms',
      AUDIT_EXPORT_AUTO_ENABLED: 'true',
    });

    await expect(service.onModuleInit()).rejects.toThrow('allowlist interna de IP');
  });

  it('deve falhar quando partner default usa SANDBOX_PSP em PAYMENT_MODE=production', async () => {
    const service = createService(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db.internal/arkhe',
        REDIS_URL: 'redis://redis.internal:6379',
        ARKHE_API_KEY_PEPPER_SECRET_NAME: 'prod/arkhe/api-key-pepper',
        ARKHE_ADMIN_TOKEN_SECRET_NAME: 'prod/arkhe/admin/token',
        PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME: 'prod/arkhe/partner-webhook-encryption',
        PAYMENT_MODE: 'production',
        WEBHOOK_PROVIDER_AKI_SECRET_NAME: 'prod/arkhe/webhook/aki',
        AUDIT_EXPORT_STORAGE: 'worm-local',
        AUDIT_SIGNING_PROVIDER: 'kms',
        AUDIT_EXPORT_AUTO_ENABLED: 'true',
      },
      {
        providers: ['AKI'],
        registeredProviders: ['AKI'],
        partnerDefaults: ['SANDBOX_PSP'],
      },
    );

    await expect(service.onModuleInit()).rejects.toThrow('provider default');
  });

  it('deve permitir sandbox controlado fora de producao', async () => {
    const service = createService({
      NODE_ENV: 'development',
      SANDBOX_TOOLS_ENABLED: 'true',
    });

    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });
});
