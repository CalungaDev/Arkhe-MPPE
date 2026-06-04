import { Injectable } from '@nestjs/common';
import { PaymentInstructionStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import {
  PaymentProviderAdapter,
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderStatusQueryInput,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  ProviderTransactionStatus,
} from '../../../../common/interfaces/payment-provider-adapter.interface';

@Injectable()
export class MockPaymentAdapter implements PaymentProviderAdapter {
  readonly providerCode = 'SANDBOX_PSP';

  async createPaymentInstruction(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildResult('secure-funds', input);
  }

  async releasePayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildResult('release-funds', input);
  }

  async refundPayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildResult('refund-funds', input);
  }

  async verifyWebhookSignature(input: PaymentProviderWebhookSignatureInput): Promise<boolean> {
    const expected = createHmac('sha256', input.secret)
      .update(`${input.timestamp}.${input.rawBody.toString('utf8')}`)
      .digest('hex');
    return this.compareHex(input.signature, expected);
  }

  async parseWebhookEvent(input: { rawBody: Buffer; providerCode: string }): Promise<PaymentProviderWebhookEvent> {
    const raw = input.rawBody.toString('utf8').trim();
    const payload = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};

    return {
      providerCode: input.providerCode,
      providerEventId: this.readString(payload.providerEventId) ?? 'mock-event',
      eventType: this.readString(payload.eventType) ?? 'payment.mock',
      partnerId: this.readString(payload.partnerId) ?? '00000000-0000-0000-0000-000000000000',
      transactionId: this.readString(payload.transactionId) ?? '00000000-0000-0000-0000-000000000000',
      paymentInstructionId:
        this.readString(payload.paymentInstructionId) ?? '00000000-0000-0000-0000-000000000000',
      instructionType: this.normalizeInstructionType(payload.instructionType),
      instructionStatus: this.mapProviderStatusToInternalStatus(this.readString(payload.instructionStatus)),
      providerReference: this.readString(payload.providerReference),
      amountMinor: this.parseAmountMinor(payload.amountMinor),
      currency: this.parseCurrency(payload.currency),
      occurredAt: this.readString(payload.occurredAt) ?? new Date().toISOString(),
      reason: this.readString(payload.reason),
      rawPayload: payload,
    };
  }

  async fetchPaymentStatus(input: PaymentProviderStatusQueryInput): Promise<ProviderTransactionStatus> {
    return this.resolveStatus(input.providerReference ?? input.idempotencyKey ?? '');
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

  private buildResult(
    operation: 'secure-funds' | 'release-funds' | 'refund-funds',
    input: PaymentProviderCommandInput,
  ): PaymentProviderCommandResult {
    return {
      success: true,
      providerReference: `mock_${operation}_${input.transactionId}`,
      rawResponse: {
        provider: 'mock',
        operation,
        partnerId: input.partnerId,
      },
    };
  }

  private resolveStatus(reference: string): ProviderTransactionStatus {
    const normalized = reference.toLowerCase();

    if (!normalized) {
      return {
        status: 'UNKNOWN',
        reason: 'Referencia ausente para consulta no mock provider.',
      };
    }

    if (normalized.includes('notfound') || normalized.includes('missing')) {
      return {
        status: 'NOT_FOUND',
        reason: 'Instrucao nao encontrada no provedor mock.',
      };
    }

    if (normalized.includes('failed') || normalized.includes('reject')) {
      return {
        status: 'FAILED',
        reason: 'Instrucao rejeitada no provedor mock.',
      };
    }

    if (normalized.includes('unknown') || normalized.includes('pending')) {
      return {
        status: 'UNKNOWN',
        reason: 'Estado ainda indefinido no provedor mock.',
      };
    }

    if (
      normalized.includes('timeout') ||
      normalized.includes('5xx') ||
      normalized.includes('servererror') ||
      normalized.includes('ratelimit') ||
      normalized.includes('rate-limit') ||
      normalized.includes('throttle')
    ) {
      return {
        status: 'UNKNOWN',
        reason: 'Estado ainda indefinido no provedor mock.',
      };
    }

    return {
      status: 'SUCCEEDED',
      providerReference: reference,
    };
  }

  private readString(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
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

  private parseAmountMinor(value: unknown): bigint {
    const raw = this.readString(value);
    if (!raw || !/^[0-9]+$/.test(raw)) {
      return 0n;
    }

    return BigInt(raw);
  }

  private parseCurrency(value: unknown): string {
    const raw = this.readString(value) ?? 'AOA';
    const normalized = raw.trim().toUpperCase();
    return /^[A-Z]{3}$/.test(normalized) ? normalized : 'AOA';
  }

  private compareHex(receivedSignature: string, expectedSignature: string): boolean {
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
