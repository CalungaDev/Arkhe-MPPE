import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { SecretsProvider } from '../secrets-provider.interface';

export class LocalSecretsProvider implements SecretsProvider {
  constructor(private readonly configService: ConfigService) {}

  async getSecret(name: string): Promise<string> {
    const normalizedName = name.trim();
    if (!normalizedName) {
      throw new Error('Nome de segredo invalido para LocalSecretsProvider.');
    }

    const directValue = this.configService.get<string>(normalizedName);
    if (directValue) {
      return directValue;
    }

    const envKey = this.toLocalEnvKey(normalizedName);
    const mappedValue = this.configService.get<string>(envKey);
    if (!mappedValue) {
      throw new Error(
        `Segredo nao encontrado no modo local. Configure ${normalizedName} ou ${envKey}.`,
      );
    }

    return mappedValue;
  }

  async signDigest(keyId: string, digest: Buffer): Promise<Buffer> {
    const secret = await this.getSecret(keyId);
    return createHmac('sha256', secret).update(digest).digest();
  }

  async verifySignature(keyId: string, digest: Buffer, signature: Buffer): Promise<boolean> {
    const expected = await this.signDigest(keyId, digest);
    if (expected.length !== signature.length) {
      return false;
    }
    return timingSafeEqual(expected, signature);
  }

  private toLocalEnvKey(name: string): string {
    const normalized = name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    return `LOCAL_SECRET_${normalized}`;
  }
}
