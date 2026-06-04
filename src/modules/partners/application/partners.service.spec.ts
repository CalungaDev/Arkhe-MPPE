import { ConfigService } from '@nestjs/config';
import { ApiKeyStatus } from '@prisma/client';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { ApiKeyService } from '../../auth/services/api-key.service';
import { PaymentProviderRegistry } from '../../payments/application/payment-provider-registry.service';
import { PartnersRepository } from '../infrastructure/partners.repository';
import { CreatePartnerApiKeyDto } from '../interfaces/dto/create-partner-api-key.dto';
import { CreatePartnerDto } from '../interfaces/dto/create-partner.dto';
import { PartnersService } from './partners.service';

describe('PartnersService', () => {
  function buildService(nodeEnv: string, partner?: { allowedIps: string[] }) {
    const prisma = {
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          partner: {
            create: jest.fn(),
          },
          partnerPaymentProvider: {
            create: jest.fn(),
          },
          partnerApiKey: {
            create: jest.fn(),
          },
        }),
      ),
      partner: {
        update: jest.fn(),
      },
    };

    const partnersRepository = {
      findById: jest.fn(async () =>
        partner
          ? {
              id: '7d3a1e75-3f28-4a6b-9d79-544302af0824',
              allowedIps: partner.allowedIps,
            }
          : null,
      ),
      createApiKey: jest.fn(async (data: { partnerId: string; status: ApiKeyStatus; requestSignatureRequired: boolean }) => ({
        id: 'api-key-id',
        partnerId: data.partnerId,
        name: 'default',
        keyPrefix: 'prefix',
        scopes: [],
        status: data.status,
        requestSignatureRequired: data.requestSignatureRequired,
        notBefore: null,
        expiresAt: null,
        revokedAt: null,
        revokedReason: null,
        lastUsedAt: null,
        lastUsedIp: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    } as unknown as jest.Mocked<PartnersRepository>;

    const apiKeyService = {
      hash: jest.fn(async () => 'hash'),
    } as unknown as ApiKeyService;

    const partnerWebhookSecretCryptoService = {
      encrypt: jest.fn(async () => 'encrypted-secret'),
    } as unknown as PartnerWebhookSecretCryptoService;

    const paymentProviderRegistry = {
      get: jest.fn(),
    } as unknown as PaymentProviderRegistry;

    const configService = {
      get: jest.fn((key: string) => (key === 'NODE_ENV' ? nodeEnv : undefined)),
    } as unknown as ConfigService;

    const service = new PartnersService(
      prisma as unknown as PrismaService,
      partnersRepository,
      apiKeyService,
      partnerWebhookSecretCryptoService,
      paymentProviderRegistry,
      configService,
    );

    return {
      service,
      prisma,
      partnersRepository,
      apiKeyService,
      paymentProviderRegistry,
    };
  }

  it('deve bloquear criacao de parceiro sem allowlist em producao', async () => {
    const { service, prisma, paymentProviderRegistry } = buildService('production');
    const dto = {
      name: 'Parceiro',
      code: 'parceiro-1',
      defaultProviderCode: 'AKI',
      allowedIps: [],
      requestSignatureRequired: true,
    } as CreatePartnerDto;

    await expect(service.createPartner(dto)).rejects.toThrow('allowlist de IP');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(paymentProviderRegistry.get).not.toHaveBeenCalled();
  });

  it('deve bloquear API key sem HMAC em producao', async () => {
    const { service, prisma, paymentProviderRegistry } = buildService('production', {
      allowedIps: ['127.0.0.1'],
    });
    const dto = {
      name: 'Parceiro',
      code: 'parceiro-1',
      defaultProviderCode: 'AKI',
      allowedIps: ['127.0.0.1'],
      requestSignatureRequired: false,
    } as CreatePartnerDto;

    await expect(service.createPartner(dto)).rejects.toThrow('assinatura HMAC');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(paymentProviderRegistry.get).not.toHaveBeenCalled();
  });

  it('deve bloquear nova API key para parceiro sem allowlist em producao', async () => {
    const { service, partnersRepository } = buildService('production', {
      allowedIps: [],
    });
    const dto = {
      name: 'rotacao',
      requestSignatureRequired: true,
    } as CreatePartnerApiKeyDto;

    await expect(
      service.createPartnerApiKey('7d3a1e75-3f28-4a6b-9d79-544302af0824', dto),
    ).rejects.toThrow('allowlist de IP');
    expect(partnersRepository.findById).toHaveBeenCalledTimes(1);
  });
});
