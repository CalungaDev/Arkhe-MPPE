import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiKeyStatus } from '@prisma/client';
import { isIP } from 'net';
import { randomBytes } from 'crypto';
import { DEFAULT_PARTNER_API_SCOPES } from '../../../common/constants/api-scopes';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';
import { buildPartnerApiKey } from '../../../common/utils/api-key.util';
import { normalizeIpAddress } from '../../../common/utils/ip-address.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { ApiKeyService } from '../../auth/services/api-key.service';
import { PaymentProviderRegistry } from '../../payments/application/payment-provider-registry.service';
import { CreatePartnerDto } from '../interfaces/dto/create-partner.dto';
import { CreatePartnerApiKeyDto } from '../interfaces/dto/create-partner-api-key.dto';
import { PartnersRepository } from '../infrastructure/partners.repository';

@Injectable()
export class PartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly partnersRepository: PartnersRepository,
    private readonly apiKeyService: ApiKeyService,
    private readonly partnerWebhookSecretCryptoService: PartnerWebhookSecretCryptoService,
    private readonly paymentProviderRegistry: PaymentProviderRegistry,
    private readonly configService: ConfigService,
  ) {}

  async createPartner(dto: CreatePartnerDto) {
    const scopes = dto.scopes?.length ? dto.scopes : DEFAULT_PARTNER_API_SCOPES;
    const requestSignatureRequired = dto.requestSignatureRequired !== false;
    const defaultProviderCode = dto.defaultProviderCode?.trim().toUpperCase();
    const allowedIps = this.normalizeAndValidateAllowedIps(dto.allowedIps);

    if (!defaultProviderCode) {
      throw new BadRequestException('defaultProviderCode e obrigatorio para criar parceiro PSP-ready.');
    }

    this.assertCreationPolicy(allowedIps, requestSignatureRequired);
    this.paymentProviderRegistry.get(defaultProviderCode);
    const keyMaterial = await this.generateApiKeyMaterial();
    const webhookSecretMaterial = await this.generateWebhookSecretMaterial();
    const signingSecretMaterial = await this.generateSigningSecretMaterial();

    const { partner, apiKeyRecord } = await this.prisma.$transaction(async (tx) => {
      const createdPartner = await tx.partner.create({
        data: {
          name: dto.name,
          code: dto.code,
          webhookUrl: dto.webhookUrl,
          apiKeyHash: keyMaterial.keyHash,
          apiKeyScopes: scopes,
          allowedIps,
          defaultProviderCode,
          webhookSecret: webhookSecretMaterial.encryptedWebhookSecret,
          webhookSecretHash: webhookSecretMaterial.webhookSecretHash,
          signingSecret: signingSecretMaterial.encryptedSigningSecret,
        },
      });

      await tx.partnerPaymentProvider.create({
        data: {
          partnerId: createdPartner.id,
          providerCode: defaultProviderCode,
          status: 'ACTIVE',
        },
      });

      const createdApiKey = await tx.partnerApiKey.create({
        data: {
          partnerId: createdPartner.id,
          name: 'default',
          keyPrefix: keyMaterial.keyPrefix,
          keyHash: keyMaterial.keyHash,
          scopes,
          status: ApiKeyStatus.ACTIVE,
          requestSignatureRequired,
        },
      });

      return {
        partner: createdPartner,
        apiKeyRecord: createdApiKey,
      };
    });

    return {
      id: partner.id,
      name: partner.name,
      code: partner.code,
      status: partner.status,
      defaultProviderCode: partner.defaultProviderCode ?? defaultProviderCode,
      allowedIps: partner.allowedIps,
      scopes,
      apiKeyId: apiKeyRecord.id,
      apiKeyPrefix: apiKeyRecord.keyPrefix,
      requestSignatureRequired: apiKeyRecord.requestSignatureRequired,
      apiKey: keyMaterial.plaintextApiKey,
      webhookSecret: webhookSecretMaterial.plaintextWebhookSecret,
      signingSecret: signingSecretMaterial.plaintextSigningSecret,
      warning: 'Store this API key securely. It will not be shown again.',
    };
  }

  async createPartnerApiKey(partnerId: string, dto: CreatePartnerApiKeyDto) {
    const partner = await this.partnersRepository.findById(partnerId);
    if (!partner) {
      throw new NotFoundException('Parceiro nao encontrado.');
    }

    const scopes = dto.scopes?.length ? dto.scopes : DEFAULT_PARTNER_API_SCOPES;
    const notBefore = dto.notBefore ? new Date(dto.notBefore) : null;
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    const requestSignatureRequired = dto.requestSignatureRequired !== false;

    this.assertCreationPolicy(partner.allowedIps, requestSignatureRequired);

    if (notBefore && expiresAt && expiresAt <= notBefore) {
      throw new BadRequestException('expiresAt deve ser maior que notBefore.');
    }

    const keyMaterial = await this.generateApiKeyMaterial();

    const createdKey = await this.partnersRepository.createApiKey({
      partnerId,
      name: dto.name,
      keyPrefix: keyMaterial.keyPrefix,
      keyHash: keyMaterial.keyHash,
      scopes,
      status: ApiKeyStatus.ACTIVE,
      notBefore,
      expiresAt,
      requestSignatureRequired,
    });

    return {
      id: createdKey.id,
      partnerId: createdKey.partnerId,
      name: createdKey.name,
      keyPrefix: createdKey.keyPrefix,
      scopes: createdKey.scopes,
      status: createdKey.status,
      requestSignatureRequired: createdKey.requestSignatureRequired,
      notBefore: createdKey.notBefore?.toISOString() ?? null,
      expiresAt: createdKey.expiresAt?.toISOString() ?? null,
      createdAt: createdKey.createdAt.toISOString(),
      apiKey: keyMaterial.plaintextApiKey,
      warning: 'Store this API key securely. It will not be shown again.',
    };
  }

  async listPartnerApiKeys(partnerId: string) {
    const partner = await this.partnersRepository.findById(partnerId);
    if (!partner) {
      throw new NotFoundException('Parceiro nao encontrado.');
    }

    const keys = await this.partnersRepository.listApiKeys(partnerId);
    return keys.map((key) => ({
      id: key.id,
      partnerId: key.partnerId,
      name: key.name,
      keyPrefix: key.keyPrefix,
      scopes: key.scopes,
      status: key.status,
      requestSignatureRequired: key.requestSignatureRequired,
      notBefore: key.notBefore?.toISOString() ?? null,
      expiresAt: key.expiresAt?.toISOString() ?? null,
      revokedAt: key.revokedAt?.toISOString() ?? null,
      revokedReason: key.revokedReason ?? null,
      lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
      lastUsedIp: key.lastUsedIp ?? null,
      createdAt: key.createdAt.toISOString(),
      updatedAt: key.updatedAt.toISOString(),
    }));
  }

  async revokePartnerApiKey(input: { partnerId: string; keyId: string; reason?: string }) {
    const existing = await this.partnersRepository.findApiKeyById(input.partnerId, input.keyId);
    if (!existing) {
      throw new NotFoundException('Chave de parceiro nao encontrada.');
    }

    if (existing.status === ApiKeyStatus.REVOKED) {
      return {
        id: existing.id,
        partnerId: existing.partnerId,
        status: existing.status,
        revokedAt: existing.revokedAt?.toISOString() ?? null,
        revokedReason: existing.revokedReason ?? null,
      };
    }

    const revokedAt = new Date();
    const revoked = await this.partnersRepository.revokeApiKey({
      partnerId: input.partnerId,
      keyId: input.keyId,
      revokedReason: input.reason,
      revokedAt,
    });

    return {
      id: revoked.id,
      partnerId: revoked.partnerId,
      status: revoked.status,
      revokedAt: revoked.revokedAt?.toISOString() ?? null,
      revokedReason: revoked.revokedReason ?? null,
    };
  }

  async rotatePartnerWebhookSecret(input: { partnerId: string; reason?: string }): Promise<{
    partnerId: string;
    rotatedAt: string;
    webhookSecret: string;
    warning: string;
  }> {
    const partner = await this.partnersRepository.findById(input.partnerId);
    if (!partner) {
      throw new NotFoundException('Parceiro nao encontrado.');
    }

    const webhookSecretMaterial = await this.generateWebhookSecretMaterial();
    const rotatedAt = new Date();

    await this.prisma.partner.update({
      where: { id: partner.id },
      data: {
        webhookSecret: webhookSecretMaterial.encryptedWebhookSecret,
        webhookSecretHash: webhookSecretMaterial.webhookSecretHash,
        updatedAt: rotatedAt,
      },
    });

    return {
      partnerId: partner.id,
      rotatedAt: rotatedAt.toISOString(),
      webhookSecret: webhookSecretMaterial.plaintextWebhookSecret,
      warning: 'Guarde este webhookSecret com seguranca. Ele nao sera exibido novamente.',
    };
  }

  async rotateSigningSecret(input: { partnerId: string; reason?: string }): Promise<{
    partnerId: string;
    rotatedAt: string;
    signingSecret: string;
    warning: string;
  }> {
    const partner = await this.partnersRepository.findById(input.partnerId);
    if (!partner) {
      throw new NotFoundException('Parceiro nao encontrado.');
    }

    const signingSecretMaterial = await this.generateSigningSecretMaterial();
    const rotatedAt = new Date();

    await this.prisma.partner.update({
      where: { id: partner.id },
      data: {
        signingSecret: signingSecretMaterial.encryptedSigningSecret,
        updatedAt: rotatedAt,
      },
    });

    return {
      partnerId: partner.id,
      rotatedAt: rotatedAt.toISOString(),
      signingSecret: signingSecretMaterial.plaintextSigningSecret,
      warning: 'Guarde este signingSecret com seguranca. Ele nao sera exibido novamente.',
    };
  }

  private async generateApiKeyMaterial(): Promise<{ keyPrefix: string; plaintextApiKey: string; keyHash: string }> {
    const keyPrefix = randomBytes(8).toString('hex');
    const secret = randomBytes(32).toString('hex');
    const plaintextApiKey = buildPartnerApiKey({ prefix: keyPrefix, secret });
    const keyHash = await this.apiKeyService.hash(plaintextApiKey);

    return {
      keyPrefix,
      plaintextApiKey,
      keyHash,
    };
  }

  private async generateWebhookSecretMaterial(): Promise<{
    plaintextWebhookSecret: string;
    encryptedWebhookSecret: string;
    webhookSecretHash: string;
  }> {
    const plaintextWebhookSecret = randomBytes(32).toString('hex');
    const encryptedWebhookSecret = await this.partnerWebhookSecretCryptoService.encrypt(plaintextWebhookSecret);
    const webhookSecretHash = await this.apiKeyService.hash(plaintextWebhookSecret);

    return {
      plaintextWebhookSecret,
      encryptedWebhookSecret,
      webhookSecretHash,
    };
  }

  private async generateSigningSecretMaterial(): Promise<{
    plaintextSigningSecret: string;
    encryptedSigningSecret: string;
  }> {
    const plaintextSigningSecret = randomBytes(32).toString('hex');
    const encryptedSigningSecret = await this.partnerWebhookSecretCryptoService.encrypt(plaintextSigningSecret);

    return {
      plaintextSigningSecret,
      encryptedSigningSecret,
    };
  }

  private normalizeAndValidateAllowedIps(allowedIps: string[] | undefined): string[] {
    if (!allowedIps?.length) {
      return [];
    }

    return allowedIps.map((entry) => this.normalizeAndValidateAllowlistEntry(entry));
  }

  private normalizeAndValidateAllowlistEntry(entry: string): string {
    const trimmedEntry = entry.trim();
    if (!trimmedEntry) {
      throw new BadRequestException('allowedIps contem entrada vazia.');
    }

    if (!trimmedEntry.includes('/')) {
      const normalizedIp = normalizeIpAddress(trimmedEntry);
      if (!isIP(normalizedIp)) {
        throw new BadRequestException(`IP invalido em allowedIps: ${trimmedEntry}.`);
      }
      return normalizedIp;
    }

    const [rawIp, rawPrefix] = trimmedEntry.split('/');
    if (!rawIp || !rawPrefix) {
      throw new BadRequestException(`CIDR invalido em allowedIps: ${trimmedEntry}.`);
    }

    const normalizedIp = normalizeIpAddress(rawIp.trim());
    const family = isIP(normalizedIp);
    if (!family) {
      throw new BadRequestException(`CIDR invalido em allowedIps: ${trimmedEntry}.`);
    }

    const parsedPrefix = Number(rawPrefix);
    const maxPrefix = family === 4 ? 32 : 128;
    if (!Number.isInteger(parsedPrefix) || parsedPrefix < 0 || parsedPrefix > maxPrefix) {
      throw new BadRequestException(`CIDR invalido em allowedIps: ${trimmedEntry}.`);
    }

    return `${normalizedIp}/${parsedPrefix}`;
  }

  private assertCreationPolicy(allowedIps: string[], requestSignatureRequired: boolean): void {
    if (this.getNodeEnv() !== 'production') {
      return;
    }

    if (allowedIps.length === 0) {
      throw new ForbiddenException('Parceiro sem allowlist de IP nao pode ser criado em producao.');
    }

    if (!requestSignatureRequired) {
      throw new ForbiddenException('API key sem assinatura HMAC nao pode ser criada em producao.');
    }
  }

  private getNodeEnv(): string {
    return (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
  }
}
