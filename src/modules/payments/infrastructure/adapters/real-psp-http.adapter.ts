import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentInstructionStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { DomainError } from '../../../../common/errors/domain-error';
import { SECRETS_PROVIDER_TOKEN } from '../../../../common/secrets/secrets.constants';
import { SecretsProvider } from '../../../../common/secrets/secrets-provider.interface';
import { PaymentProviderAdapter } from '../../domain/payment-provider.adapter';
import {
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  PaymentProviderStatusQueryInput,
  ProviderTransactionStatus,
} from '../../domain/payment-provider.types';

type PspHttpResponse = {
  providerReference?: string;
  status?: string;
  success?: boolean;
  reason?: string;
  amountMinor?: string;
  currency?: string;
  [key: string]: unknown;
};

@Injectable()
export class RealPspHttpAdapter implements PaymentProviderAdapter {
  readonly providerCode: string;
  private readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly configService: ConfigService,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {
    this.providerCode = (
      this.configService.get<string>('REAL_PSP_PROVIDER_CODE') ??
      this.configService.get<string>('REAL_PSP_CODE') ??
      'REAL_PSP'
    )
      .trim()
      .toUpperCase();
    this.baseUrl = (this.configService.get<string>('REAL_PSP_BASE_URL') ?? '').trim().replace(/\/+$/g, '');
    this.apiToken = (this.configService.get<string>('REAL_PSP_API_TOKEN') ?? '').trim();
    const configuredTimeout = Number(this.configService.get<string>('REAL_PSP_TIMEOUT_MS') ?? '8000');
    this.timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? Math.floor(configuredTimeout) : 8000;
  }

  isEnabled(): boolean {
    return (this.configService.get<string>('REAL_PSP_ENABLED') ?? 'false').trim().toLowerCase() === 'true';
  }

  async createPaymentInstruction(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    const response = await this.sendCommand('/payments/deposit-intents', input);
    return this.toCommandResult(response, input, 'deposit');
  }

  async releasePayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    const response = await this.sendCommand('/payments/releases', input);
    return this.toCommandResult(response, input, 'release');
  }

  async refundPayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    const response = await this.sendCommand('/payments/refunds', input);
    return this.toCommandResult(response, input, 'refund');
  }

  async verifyWebhookSignature(input: PaymentProviderWebhookSignatureInput): Promise<boolean> {
    const secret = await this.getHmacSecret();
    const expected = createHmac('sha256', secret)
      .update(`${input.timestamp}.${input.rawBody.toString('utf8')}`)
      .digest('hex');

    return this.timingSafeHexCompare(input.signature, expected);
  }

  async parseWebhookEvent(input: { rawBody: Buffer; providerCode: string }): Promise<PaymentProviderWebhookEvent> {
    const payload = await this.parseResponseJson({ text: async () => input.rawBody.toString('utf8') } as Response);
    return {
      providerCode: input.providerCode,
      providerEventId: this.readString(payload.providerEventId) ?? '',
      eventType: this.readString(payload.eventType) ?? '',
      partnerId: this.readString(payload.partnerId) ?? '',
      transactionId: this.readString(payload.transactionId) ?? '',
      paymentInstructionId: this.readString(payload.paymentInstructionId) ?? '',
      instructionType: this.normalizeInstructionType(payload.instructionType),
      instructionStatus: this.mapProviderStatusToInternalStatus(this.readString(payload.status)),
      providerReference: this.readString(payload.providerReference),
      amountMinor: this.parseAmountMinor(payload.amountMinor) ?? 0n,
      currency: this.parseCurrency(payload.currency) ?? 'AOA',
      occurredAt: this.readString(payload.occurredAt) ?? new Date().toISOString(),
      reason: this.readString(payload.reason),
      rawPayload: payload,
    };
  }

  async fetchPaymentStatus(input: PaymentProviderStatusQueryInput): Promise<ProviderTransactionStatus> {
    this.assertConfigured();
    const query = new URLSearchParams({
      partnerId: input.partnerId,
      providerCode: input.providerCode,
      transactionId: input.transactionId,
      instructionType: input.instructionType,
      ...(input.paymentInstructionId ? { paymentInstructionId: input.paymentInstructionId } : {}),
      ...(input.providerReference ? { providerReference: input.providerReference } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    });

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await this.buildSignature({ timestamp, body: '' });
    const headers = this.buildHeaders(timestamp, signature);

    const response = await fetch(`${this.baseUrl}/payments/status?${query.toString()}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const payload = await this.parseResponseJson(response);
    if (!response.ok) {
      throw new DomainError(
        'PAYMENT_PROVIDER_STATUS_QUERY_FAILED',
        `Falha ao consultar status no provedor ${this.providerCode}: HTTP ${response.status}.`,
        {
          providerCode: this.providerCode,
          httpStatus: response.status,
          payload,
        },
      );
    }

    const mappedStatus = this.mapProviderStatus(payload.status);
    return {
      providerReference: this.readString(payload.providerReference) ?? input.providerReference,
      status: mappedStatus,
      amountMinor: this.parseAmountMinor(payload.amountMinor),
      currency: this.parseCurrency(payload.currency),
      reason: this.readString(payload.reason),
      raw: payload,
    };
  }

  async createDepositIntent(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.createPaymentInstruction(input);
  }

  async releaseFunds(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.releasePayment(input);
  }

  async refundFunds(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.refundPayment(input);
  }

  async getTransactionStatus(input: PaymentProviderStatusQueryInput): Promise<ProviderTransactionStatus> {
    return this.fetchPaymentStatus(input);
  }

  private async sendCommand(path: string, input: PaymentProviderCommandInput): Promise<PspHttpResponse> {
    this.assertConfigured();
    const requestBody = JSON.stringify({
      partnerId: input.partnerId,
      paymentInstructionId: input.paymentInstructionId,
      transactionId: input.transactionId,
      amountMinor: input.amountMinor.toString(),
      currency: input.currency,
      idempotencyKey: input.idempotencyKey,
      providerReference: input.providerReference ?? null,
    });

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await this.buildSignature({ timestamp, body: requestBody });
    const headers = this.buildHeaders(timestamp, signature);

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: requestBody,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const payload = await this.parseResponseJson(response);
    if (!response.ok) {
      throw new DomainError(
        'PAYMENT_PROVIDER_DISPATCH_FAILED',
        `Falha ao iniciar instrucao no provedor ${this.providerCode}: HTTP ${response.status}.`,
        {
          providerCode: this.providerCode,
          httpStatus: response.status,
          payload,
        },
      );
    }

    return payload;
  }

  private toCommandResult(
    payload: PspHttpResponse,
    input: PaymentProviderCommandInput,
    operation: 'deposit' | 'release' | 'refund',
  ): PaymentProviderCommandResult {
    const providerReference =
      this.readString(payload.providerReference) ??
      `${this.providerCode.toLowerCase()}_${operation}_${input.transactionId}`;

    const success = payload.success !== false && this.mapProviderStatus(payload.status) !== 'FAILED';
    const failureMessage = success ? undefined : this.readString(payload.reason) ?? 'Falha reportada pelo provedor.';

    return {
      success,
      providerReference,
      rawResponse: payload,
      failureCode: success ? undefined : 'PROVIDER_REJECTED',
      failureMessage,
    };
  }

  private buildHeaders(timestamp: string, signature: string): Record<string, string> {
    return {
      'content-type': 'application/json',
      'x-arkhe-timestamp': timestamp,
      'x-arkhe-signature': signature,
      ...(this.apiToken ? { authorization: `Bearer ${this.apiToken}` } : {}),
    };
  }

  private async buildSignature(input: { timestamp: string; body: string }): Promise<string> {
    const secret = await this.getHmacSecret();
    const digest = createHmac('sha256', secret)
      .update(`${input.timestamp}.${input.body}`, 'utf8')
      .digest('hex');
    return `v1=${digest}`;
  }

  private async getHmacSecret(): Promise<string> {
    const secretName = (this.configService.get<string>('REAL_PSP_HMAC_SECRET_NAME') ?? '').trim();
    if (secretName) {
      return this.secretsProvider.getSecret(secretName);
    }

    const localSecret = (this.configService.get<string>('REAL_PSP_HMAC_SECRET') ?? '').trim();
    if (localSecret) {
      return localSecret;
    }

    throw new DomainError(
      'PAYMENT_PROVIDER_CONFIG_INVALID',
      `Segredo HMAC ausente para provider ${this.providerCode}. Configure REAL_PSP_HMAC_SECRET_NAME ou REAL_PSP_HMAC_SECRET.`,
    );
  }

  private assertConfigured(): void {
    if (!this.baseUrl) {
      throw new DomainError(
        'PAYMENT_PROVIDER_CONFIG_INVALID',
        `REAL_PSP_BASE_URL obrigatorio para provider ${this.providerCode}.`,
      );
    }
  }

  private mapProviderStatus(rawStatus: unknown): ProviderTransactionStatus['status'] {
    const normalized = String(rawStatus ?? '').trim().toUpperCase();
    switch (normalized) {
      case 'SUCCEEDED':
      case 'SUCCESS':
      case 'PAID':
      case 'COMPLETED':
        return 'SUCCEEDED';
      case 'FAILED':
      case 'REJECTED':
      case 'DECLINED':
      case 'CANCELLED':
        return 'FAILED';
      case 'PROCESSING':
      case 'PENDING':
      case 'IN_PROGRESS':
        return 'PROCESSING';
      case 'NOT_FOUND':
      case 'MISSING':
        return 'NOT_FOUND';
      default:
        return 'UNKNOWN';
    }
  }

  mapProviderStatusToInternalStatus(providerStatus: string | undefined): PaymentInstructionStatus {
    const normalized = String(providerStatus ?? '').trim().toUpperCase();
    switch (normalized) {
      case 'SUCCEEDED':
      case 'SUCCESS':
      case 'PAID':
      case 'COMPLETED':
        return PaymentInstructionStatus.SUCCEEDED;
      case 'FAILED':
      case 'REJECTED':
      case 'DECLINED':
      case 'CANCELLED':
        return PaymentInstructionStatus.FAILED;
      case 'PROCESSING':
      case 'PENDING':
      case 'IN_PROGRESS':
        return PaymentInstructionStatus.PROCESSING;
      case 'UNKNOWN':
      case 'NOT_FOUND':
      case 'MISSING':
      default:
        return PaymentInstructionStatus.UNKNOWN;
    }
  }

  private parseAmountMinor(value: unknown): bigint | undefined {
    const raw = this.readString(value);
    if (!raw || !/^[0-9]+$/.test(raw)) {
      return undefined;
    }
    return BigInt(raw);
  }

  private parseCurrency(value: unknown): string | undefined {
    const raw = this.readString(value);
    if (!raw) {
      return undefined;
    }
    const normalized = raw.trim().toUpperCase();
    return /^[A-Z]{3}$/.test(normalized) ? normalized : undefined;
  }

  private readString(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  private async parseResponseJson(response: Response): Promise<PspHttpResponse> {
    const textBody = await response.text();
    if (!textBody) {
      return {};
    }

    try {
      const parsed = JSON.parse(textBody) as Record<string, unknown>;
      return parsed as PspHttpResponse;
    } catch {
      return { rawBody: textBody };
    }
  }

  private normalizeInstructionType(value: unknown): 'DEPOSIT' | 'RELEASE' | 'REFUND' {
    const normalized = String(value ?? '').trim().toUpperCase();
    switch (normalized) {
      case 'RELEASE':
        return 'RELEASE';
      case 'REFUND':
        return 'REFUND';
      case 'DEPOSIT':
      default:
        return 'DEPOSIT';
    }
  }

  private timingSafeHexCompare(receivedSignature: string, expectedSignature: string): boolean {
    const received = receivedSignature.trim().replace(/^v1=/i, '').toLowerCase();
    const expected = expectedSignature.trim().toLowerCase();

    if (!/^[0-9a-f]+$/.test(received) || !/^[0-9a-f]+$/.test(expected)) {
      return false;
    }

    const receivedBuffer = Buffer.from(received, 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');

    if (receivedBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return timingSafeEqual(receivedBuffer, expectedBuffer);
  }
}
