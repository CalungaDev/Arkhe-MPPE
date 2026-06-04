import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash } from 'crypto';

type PartnerRequest = {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
};

@Injectable()
export class PartnerPreAuthThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: PartnerRequest): Promise<string> {
    const ip = req.ip ?? 'unknown';
    const userAgent = this.getSingleHeader(req.headers['user-agent']) ?? 'unknown';
    const fingerprintHash = createHash('sha256')
      .update(`${ip}|${userAgent}`)
      .digest('hex')
      .slice(0, 16);

    return `preauth:ip:${ip}:fp:${fingerprintHash}`;
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    if (Array.isArray(value)) {
      return value[0];
    }

    return value;
  }
}
