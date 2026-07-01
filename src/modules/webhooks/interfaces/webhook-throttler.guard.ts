import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerRequest,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { createHash } from 'crypto';

type WebhookRequest = {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
};

/**
 * Rate-limiting guard for inbound provider webhook endpoints.
 *
 * Tracks by IP + User-Agent fingerprint (pre-auth) since webhooks
 * arrive from PSP servers without partner authentication context.
 *
 * Uses webhook-specific limits (WEBHOOK_RATE_LIMIT_MAX_REQUESTS /
 * WEBHOOK_RATE_LIMIT_WINDOW_MS) so that bursts during payment
 * processing do not compete with partner API rate-limit quotas.
 */
@Injectable()
export class WebhookThrottlerGuard extends ThrottlerGuard {
  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly configService: ConfigService,
  ) {
    super(options, storageService, reflector);
  }

  protected async getTracker(req: WebhookRequest): Promise<string> {
    const ip = req.ip ?? 'unknown';
    const userAgent = this.getSingleHeader(req.headers['user-agent']) ?? 'unknown';
    const fingerprintHash = createHash('sha256')
      .update(`${ip}|${userAgent}`)
      .digest('hex')
      .slice(0, 16);

    return `webhook:ip:${ip}:fp:${fingerprintHash}`;
  }

  protected async handleRequest(request: ThrottlerRequest): Promise<boolean> {
    const { context, throttler, getTracker, generateKey, blockDuration } = request;

    const webhookLimit = Number(
      this.configService.get<string>('WEBHOOK_RATE_LIMIT_MAX_REQUESTS') ?? '300',
    );
    const webhookTtl = Number(
      this.configService.get<string>('WEBHOOK_RATE_LIMIT_WINDOW_MS') ?? '60000',
    );

    return super.handleRequest({
      context,
      limit: webhookLimit,
      ttl: webhookTtl,
      throttler,
      blockDuration,
      getTracker,
      generateKey,
    });
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }
}
