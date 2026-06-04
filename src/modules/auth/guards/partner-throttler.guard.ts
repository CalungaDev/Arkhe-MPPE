import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash } from 'crypto';

type PartnerRequest = {
  partner?: {
    id: string;
  };
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  method?: string;
  path?: string;
};

@Injectable()
export class PartnerThrottlerGuard extends ThrottlerGuard {
  private readonly logger = new Logger(PartnerThrottlerGuard.name);

  protected async getTracker(req: PartnerRequest): Promise<string> {
    const partnerIdFromContext = req.partner?.id;
    if (partnerIdFromContext) {
      return `partner:${partnerIdFromContext}`;
    }

    const xPartnerIdHeader = this.getSingleHeader(req.headers['x-partner-id']);
    if (xPartnerIdHeader) {
      this.logger.warn(
        `EVENTO_SEGURANCA_THROTTLING: cabecalho x-partner-id ignorado em pre-auth. path=${req.path ?? 'n/a'} metodo=${req.method ?? 'n/a'} ip=${req.ip ?? 'unknown'} partnerIdHeader=${xPartnerIdHeader}`,
      );
    }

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
