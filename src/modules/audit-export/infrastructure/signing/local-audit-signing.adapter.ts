import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditSigningAdapter } from './audit-signing.adapter';

@Injectable()
export class LocalAuditSigningAdapter implements AuditSigningAdapter {
  readonly defaultSigningKeyId: string;
  private readonly signingSecret: string;

  constructor(private readonly configService: ConfigService) {
    this.defaultSigningKeyId = this.configService.get<string>('AUDIT_EXPORT_SIGNING_KEY_ID') ?? 'local-dev-key';
    this.signingSecret = this.configService.get<string>('AUDIT_EXPORT_SIGNING_SECRET') ?? 'audit_export_dev_secret';
  }

  async sign(input: { keyId: string; payloadHash: string }): Promise<{ signature: string; signingKeyId: string }> {
    const signature = createHmac('sha256', this.signingSecret).update(input.payloadHash).digest('hex');
    return {
      signature,
      signingKeyId: input.keyId || this.defaultSigningKeyId,
    };
  }

  async verify(input: { keyId: string; payloadHash: string; signature: string }): Promise<boolean> {
    const expected = createHmac('sha256', this.signingSecret).update(input.payloadHash).digest('hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    const providedBuffer = Buffer.from(input.signature, 'hex');

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return timingSafeEqual(expectedBuffer, providedBuffer);
  }
}
