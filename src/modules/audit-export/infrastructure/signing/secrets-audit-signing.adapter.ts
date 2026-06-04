import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SECRETS_PROVIDER_TOKEN } from '../../../../common/secrets/secrets.constants';
import { SecretsProvider } from '../../../../common/secrets/secrets-provider.interface';
import { AuditSigningAdapter } from './audit-signing.adapter';

@Injectable()
export class SecretsAuditSigningAdapter implements AuditSigningAdapter {
  readonly defaultSigningKeyId: string;

  constructor(
    private readonly configService: ConfigService,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {
    this.defaultSigningKeyId = this.configService.get<string>('AUDIT_EXPORT_SIGNING_KEY_ID') ?? 'audit-export-key';
  }

  async sign(input: {
    keyId: string;
    payloadHash: string;
  }): Promise<{ signature: string; signingKeyId: string }> {
    const signingKeyId = input.keyId || this.defaultSigningKeyId;
    const digestBuffer = Buffer.from(input.payloadHash, 'hex');
    const signature = await this.secretsProvider.signDigest(signingKeyId, digestBuffer);
    return {
      signature: signature.toString('hex'),
      signingKeyId,
    };
  }

  async verify(input: { keyId: string; payloadHash: string; signature: string }): Promise<boolean> {
    const signingKeyId = input.keyId || this.defaultSigningKeyId;
    const digestBuffer = Buffer.from(input.payloadHash, 'hex');
    const signatureBuffer = Buffer.from(input.signature, 'hex');

    return this.secretsProvider.verifySignature(signingKeyId, digestBuffer, signatureBuffer);
  }
}
