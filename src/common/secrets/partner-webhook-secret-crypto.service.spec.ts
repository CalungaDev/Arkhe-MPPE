import { ConfigService } from '@nestjs/config';
import { SecretsProvider } from './secrets-provider.interface';
import { PartnerWebhookSecretCryptoService } from './partner-webhook-secret-crypto.service';

describe('PartnerWebhookSecretCryptoService', () => {
  it('deve cifrar e decifrar webhook secret com envelope AES-GCM', async () => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY') {
          return 'arkhe-dev-webhook-secret-encryption-key';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const secretsProvider = {
      getSecret: jest.fn(),
      signDigest: jest.fn(),
      verifySignature: jest.fn(),
    } as unknown as SecretsProvider;

    const service = new PartnerWebhookSecretCryptoService(
      configService,
      secretsProvider,
    );

    const encrypted = await service.encrypt('whsec_test_123');

    expect(encrypted.startsWith('enc:v1:')).toBe(true);
    await expect(service.decrypt(encrypted)).resolves.toBe('whsec_test_123');
  });

  it('deve aceitar segredo legado sem envelope para suportar rotacao progressiva', async () => {
    const configService = {
      get: jest.fn(),
    } as unknown as ConfigService;

    const secretsProvider = {
      getSecret: jest.fn(),
      signDigest: jest.fn(),
      verifySignature: jest.fn(),
    } as unknown as SecretsProvider;

    const service = new PartnerWebhookSecretCryptoService(
      configService,
      secretsProvider,
    );

    await expect(service.decrypt('whsec_legacy_plaintext')).resolves.toBe('whsec_legacy_plaintext');
  });
});
