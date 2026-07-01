import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentProviderRegistry } from '../../modules/payments/application/payment-provider-registry.service';

@Injectable()
export class ProductionSafetyService implements OnModuleInit {
  private readonly logger = new Logger(ProductionSafetyService.name);
  private readonly legacySandboxFlag = ['ALLOW', 'FAKE', 'PSP'].join('_');
  private readonly legacySandboxProviderCode = ['FAKE', 'PSP'].join('_');

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly paymentProviderRegistry: PaymentProviderRegistry,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.assertProductionSafety();
    this.logger.log('Validacoes de safety de producao concluidas.');
  }

  async assertProductionSafety(): Promise<void> {
    this.validateEnvironment();
    await this.validateDatabaseState();
  }

  private validateEnvironment(): void {
    const nodeEnv = this.getNodeEnv();
    if (nodeEnv !== 'production') {
      return;
    }

    this.assertFlagDisabled('SANDBOX_TOOLS_ENABLED');
    this.assertFlagDisabled(this.legacySandboxFlag);
    this.assertFlagDisabled('ALLOW_SANDBOX_PSP');

    const secretsProvider = (this.configService.get<string>('SECRETS_PROVIDER') ?? 'local').trim().toLowerCase();
    if (secretsProvider === 'local' && !this.getBoolean('ALLOW_LOCAL_SECRETS_IN_PRODUCTION')) {
      throw new Error(
        'Configuracao insegura: SECRETS_PROVIDER=local exige ALLOW_LOCAL_SECRETS_IN_PRODUCTION=true em producao.',
      );
    }

    const docsEnabled = this.getBoolean('ENABLE_API_DOCS');
    const docsOverride = this.getBoolean('ALLOW_PRODUCTION_API_DOCS_OVERRIDE');
    if (docsEnabled && !docsOverride) {
      throw new Error('Configuracao insegura: ENABLE_API_DOCS nao pode estar ativo em producao.');
    }

    const corsOrigin = (this.configService.get<string>('CORS_ORIGIN') ?? '').trim();
    if (corsOrigin === '*') {
      throw new Error('Configuracao insegura: CORS_ORIGIN=* nao e permitido em producao.');
    }

    const databaseUrl = (this.configService.get<string>('DATABASE_URL') ?? '').trim();
    if (this.isLocalConnection(databaseUrl)) {
      throw new Error('Configuracao insegura: DATABASE_URL apontando para localhost nao e permitido em producao.');
    }

    const redisUrl = this.resolveRedisUrl();
    if (this.isLocalConnection(redisUrl)) {
      throw new Error('Configuracao insegura: Redis localhost nao e permitido em producao.');
    }

    this.assertConfigured('ARKHE_API_KEY_PEPPER_SECRET_NAME', 'API_KEY_PEPPER', 'API_KEY_PEPPER ausente em producao.');
    this.assertConfigured(
      'ARKHE_ADMIN_TOKEN_SECRET_NAME',
      'ADMIN_AUTH_TOKEN_SECRET',
      'Segredo administrativo ausente em producao.',
    );
    this.assertConfigured(
      'PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME',
      'PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY',
      'Chave de cifragem de webhook secret ausente em producao.',
    );
    this.assertStrongLiteralSecret('API_KEY_PEPPER', 'API_KEY_PEPPER fraco em producao.', 32);
    this.assertStrongLiteralSecret('ADMIN_AUTH_TOKEN_SECRET', 'Segredo administrativo fraco em producao.', 32);
    this.assertStrongLiteralSecret(
      'PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY',
      'Chave de cifragem de webhook secret fraca em producao.',
      32,
    );
    this.assertConfigured(
      'OPS_INTERNAL_API_KEY',
      'OPS_INTERNAL_API_KEY',
      'Chave interna de operacoes ausente em producao.',
    );
    this.assertStrongLiteralSecret('OPS_INTERNAL_API_KEY', 'Chave interna de operacoes fraca em producao.', 24);
    this.assertInternalAllowlistConfigured();

    this.assertAuditExportSafetyInProduction();
  }

  private async validateDatabaseState(): Promise<void> {
    const nodeEnv = this.getNodeEnv();
    if (nodeEnv !== 'production') {
      return;
    }

    const insecurePartnerKeys = await this.prisma.partnerApiKey.findMany({
      where: {
        status: 'ACTIVE',
        requestSignatureRequired: false,
      },
      select: {
        id: true,
        partnerId: true,
      },
    });

    if (insecurePartnerKeys.length > 0) {
      const [first] = insecurePartnerKeys;
      throw new Error(
        `Configuracao insegura: chave ativa sem assinatura obrigatoria encontrada para o parceiro ${first.partnerId}.`,
      );
    }

    const activePartners = await this.prisma.partner.findMany({
      where: {
        status: 'ACTIVE',
      },
      select: {
        id: true,
        allowedIps: true,
        signingSecret: true,
      },
    });

    const partnersWithoutAllowlist = activePartners.filter((partner) => partner.allowedIps.length === 0);
    if (partnersWithoutAllowlist.length > 0) {
      const [first] = partnersWithoutAllowlist;
      throw new Error(
        `Configuracao insegura: parceiro ativo ${first.id} sem allowlist de IP nao pode operar em producao.`,
      );
    }

    const partnersWithoutSigningSecret = activePartners.filter((partner) => !partner.signingSecret);
    if (partnersWithoutSigningSecret.length > 0) {
      const [first] = partnersWithoutSigningSecret;
      throw new Error(
        `Configuracao insegura: parceiro ativo ${first.id} sem signingSecret nao pode operar em producao.`,
      );
    }

    const paymentMode = (this.configService.get<string>('PAYMENT_MODE') ?? 'sandbox').trim().toLowerCase();
    const providers = await this.prisma.partnerPaymentProvider.findMany({
      where: { status: 'ACTIVE' },
      select: { providerCode: true, partnerId: true },
    });
    const partners = await this.prisma.partner.findMany({
      select: { id: true, defaultProviderCode: true },
    });

    if (providers.length === 0) {
      throw new Error('Configuracao insegura: PAYMENT_MODE=production exige ao menos um provedor ativo.');
    }

    const registeredProviders = new Set(this.paymentProviderRegistry.listProviderCodes());
    for (const provider of providers) {
      const providerCode = provider.providerCode.trim().toUpperCase();

      if (providerCode === 'SANDBOX_PSP' || providerCode === this.legacySandboxProviderCode) {
        throw new Error(
          `Configuracao insegura: parceiro ${provider.partnerId} usa provider sandbox (${providerCode}) em PAYMENT_MODE=production.`,
        );
      }

      if (!registeredProviders.has(providerCode)) {
        throw new Error(
          `Configuracao insegura: provider ${providerCode} nao possui adapter real registado para PAYMENT_MODE=production.`,
        );
      }

      const secretNameKey = `WEBHOOK_PROVIDER_${providerCode}_SECRET_NAME`;
      const secretValueKey = `WEBHOOK_PROVIDER_${providerCode}_SECRET`;
      this.assertConfigured(
        secretNameKey,
        secretValueKey,
        `Segredo HMAC ausente para o provedor ${providerCode} em PAYMENT_MODE=production.`,
      );
    }

    for (const partner of partners) {
      const defaultProviderCode = partner.defaultProviderCode?.trim().toUpperCase();
      if (defaultProviderCode === 'SANDBOX_PSP' || defaultProviderCode === this.legacySandboxProviderCode) {
        throw new Error(
          `Configuracao insegura: parceiro ${partner.id} usa SANDBOX_PSP como provider default em producao.`,
        );
      }
    }
  }

  private assertFlagDisabled(flagName: string): void {
    if (this.getBoolean(flagName)) {
      throw new Error(`Configuracao insegura: ${flagName} nao pode estar ativo em producao.`);
    }
  }

  private assertConfigured(secretNameKey: string, fallbackKey: string, errorMessage: string): void {
    const secretName = (this.configService.get<string>(secretNameKey) ?? '').trim();
    const fallbackValue = (this.configService.get<string>(fallbackKey) ?? '').trim();

    if (!secretName && !fallbackValue) {
      throw new Error(errorMessage);
    }
  }

  private assertStrongLiteralSecret(key: string, errorMessage: string, minLength: number): void {
    const value = (this.configService.get<string>(key) ?? '').trim();
    if (value && value.length < minLength) {
      throw new Error(errorMessage);
    }
  }

  private assertInternalAllowlistConfigured(): void {
    const rawAllowlist = (
      this.configService.get<string>('OPS_INTERNAL_IP_ALLOWLIST') ??
      this.configService.get<string>('OPS_INTERNAL_ALLOWED_IPS') ??
      ''
    ).trim();

    if (!rawAllowlist) {
      throw new Error('Configuracao insegura: allowlist interna de IP ausente em producao.');
    }

    const entries = rawAllowlist
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (entries.length === 0) {
      throw new Error('Configuracao insegura: allowlist interna de IP vazia em producao.');
    }
  }

  private resolveRedisUrl(): string {
    const explicitRedisUrl = (this.configService.get<string>('REDIS_URL') ?? '').trim();
    if (explicitRedisUrl) {
      return explicitRedisUrl;
    }

    const host = (this.configService.get<string>('REDIS_HOST') ?? 'localhost').trim();
    const port = (this.configService.get<string>('REDIS_PORT') ?? '6379').trim();
    return `redis://${host}:${port}`;
  }

  private isLocalConnection(connectionString: string): boolean {
    const normalized = connectionString.trim().toLowerCase();
    return (
      normalized.includes('localhost') ||
      normalized.includes('127.0.0.1') ||
      normalized.includes('://postgres:') === false && normalized.includes('://localhost')
    );
  }

  private getBoolean(key: string): boolean {
    return (this.configService.get<string>(key) ?? 'false').trim().toLowerCase() === 'true';
  }

  private getNodeEnv(): string {
    return (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
  }

  private assertAuditExportSafetyInProduction(): void {
    const storageMode = (
      this.configService.get<string>('AUDIT_EXPORT_STORAGE') ??
      this.configService.get<string>('AUDIT_EXPORT_STORAGE_MODE') ??
      'local'
    )
      .trim()
      .toLowerCase();

    const signingMode = (
      this.configService.get<string>('AUDIT_SIGNING_PROVIDER') ??
      this.configService.get<string>('AUDIT_EXPORT_SIGNING_MODE') ??
      'local'
    )
      .trim()
      .toLowerCase();

    const wormModes = new Set(['worm-local', 'worm', 's3_object_lock']);
    if (!wormModes.has(storageMode)) {
      throw new Error('Configuracao insegura: storage de auditoria em producao exige modo WORM.');
    }

    if (signingMode === 'local' && !this.getBoolean('ALLOW_LOCAL_AUDIT_SIGNING_IN_PRODUCTION')) {
      throw new Error('Configuracao insegura: assinatura de auditoria local nao e permitida em producao.');
    }

    if (signingMode === 'local') {
      this.assertStrongLiteralSecret(
        'AUDIT_EXPORT_SIGNING_SECRET',
        'Configuracao insegura: AUDIT_EXPORT_SIGNING_SECRET fraco em producao.',
        32,
      );
    }

    if (!this.getBoolean('AUDIT_EXPORT_AUTO_ENABLED')) {
      throw new Error('Configuracao insegura: AUDIT_EXPORT_AUTO_ENABLED deve estar ativo em producao.');
    }
  }
}
