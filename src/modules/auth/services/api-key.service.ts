import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { hashApiKey, safeCompareHash } from '../../../common/utils/api-key.util';
import { SECRETS_PROVIDER_TOKEN } from '../../../common/secrets/secrets.constants';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';

@Injectable()
export class ApiKeyService {
  private pepperCache: string | null = null;

  constructor(
    private readonly configService: ConfigService,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {}

  async hash(apiKey: string): Promise<string> {
    const pepper = await this.getPepper();
    return hashApiKey(apiKey, pepper);
  }

  async verify(apiKey: string, expectedHash: string): Promise<boolean> {
    const receivedHash = await this.hash(apiKey);
    return safeCompareHash(receivedHash, expectedHash);
  }

  private async getPepper(): Promise<string> {
    if (this.pepperCache) {
      return this.pepperCache;
    }

    const secretName = this.configService.get<string>('ARKHE_API_KEY_PEPPER_SECRET_NAME');
    if (secretName) {
      const secret = await this.secretsProvider.getSecret(secretName);
      this.pepperCache = secret;
      return secret;
    }

    const legacyPepper = this.configService.get<string>('API_KEY_PEPPER');
    if (!legacyPepper) {
      throw new Error(
        'Pepper da API key nao configurado. Defina ARKHE_API_KEY_PEPPER_SECRET_NAME ou API_KEY_PEPPER.',
      );
    }

    this.pepperCache = legacyPepper;
    return legacyPepper;
  }
}
