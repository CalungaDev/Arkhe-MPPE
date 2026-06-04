import { ConfigService } from '@nestjs/config';
import { LocalSecretsProvider } from './local-secrets.provider';

describe('LocalSecretsProvider', () => {
  it('deve ler segredo por nome direto', async () => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'prod/arkhe/api-key-pepper') {
          return 'pepper-secret';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const provider = new LocalSecretsProvider(configService);
    await expect(provider.getSecret('prod/arkhe/api-key-pepper')).resolves.toBe('pepper-secret');
  });

  it('deve assinar e verificar digest', async () => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'my-signing-key') {
          return 'signing-secret';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const provider = new LocalSecretsProvider(configService);
    const digest = Buffer.from('digest-data', 'utf8');
    const signature = await provider.signDigest('my-signing-key', digest);

    await expect(provider.verifySignature('my-signing-key', digest, signature)).resolves.toBe(true);
  });
});
