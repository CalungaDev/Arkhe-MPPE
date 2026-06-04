import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { SECRETS_PROVIDER_TOKEN } from './secrets.constants';
import { SecretsProvider } from './secrets-provider.interface';

const WEBHOOK_SECRET_ENVELOPE_PREFIX = 'enc:v1:';

@Injectable()
export class PartnerWebhookSecretCryptoService {
  private encryptionKeyPromise: Promise<Buffer> | null = null;

  constructor(
    private readonly configService: ConfigService,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {}

  async encrypt(plaintext: string): Promise<string> {
    const normalizedPlaintext = plaintext.trim();
    if (!normalizedPlaintext) {
      throw new Error('Webhook secret invalido para cifragem.');
    }

    const key = await this.getEncryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(normalizedPlaintext, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return `${WEBHOOK_SECRET_ENVELOPE_PREFIX}${Buffer.concat([iv, authTag, ciphertext]).toString('base64')}`;
  }

  async decrypt(storedValue: string): Promise<string> {
    const normalizedStoredValue = storedValue.trim();
    if (!normalizedStoredValue) {
      throw new Error('Webhook secret cifrado invalido.');
    }

    if (!normalizedStoredValue.startsWith(WEBHOOK_SECRET_ENVELOPE_PREFIX)) {
      return normalizedStoredValue;
    }

    const payload = normalizedStoredValue.slice(WEBHOOK_SECRET_ENVELOPE_PREFIX.length);
    const raw = Buffer.from(payload, 'base64');
    if (raw.length <= 28) {
      throw new Error('Envelope de webhook secret invalido.');
    }

    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = await this.getEncryptionKey();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  }

  private async getEncryptionKey(): Promise<Buffer> {
    if (!this.encryptionKeyPromise) {
      this.encryptionKeyPromise = this.resolveEncryptionKey();
    }

    return this.encryptionKeyPromise;
  }

  private async resolveEncryptionKey(): Promise<Buffer> {
    const secretName = (this.configService.get<string>('PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME') ?? '').trim();
    if (secretName) {
      const secret = await this.secretsProvider.getSecret(secretName);
      return this.deriveKey(secret);
    }

    const literalKey = (this.configService.get<string>('PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY') ?? '').trim();
    if (!literalKey) {
      throw new Error(
        'Chave de cifragem do webhook secret nao configurada. Defina PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME ou PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY.',
      );
    }

    return this.deriveKey(literalKey);
  }

  private deriveKey(rawSecret: string): Buffer {
    return createHash('sha256').update(rawSecret, 'utf8').digest();
  }
}
