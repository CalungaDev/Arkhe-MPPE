import { Injectable } from '@nestjs/common';
import { PaymentInstructionStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { PaymentProviderAdapter } from '../../domain/payment-provider.adapter';
import {
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderStatusQueryInput,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  ProviderTransactionStatus,
} from '../../domain/payment-provider.types';

@Injectable()
export class SandboxPspAdapter implements PaymentProviderAdapter {
  readonly providerCode: string = 'SANDBOX_PSP';

  async createPaymentInstruction(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildCommandResult('deposit', input);
  }

  async releasePayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildCommandResult('release', input);
  }

  async refundPayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult> {
    return this.buildCommandResult('refund', input);
  }

  async verifyWebhookSignature(input: PaymentProviderWebhookSignatureInput): Promise<boolean> {
    const expectedSignature = createHmac('sha256', input.secret)
      .update(`${input.timestamp}.${input.rawBody.toString('utf8')}`)
      .digest('hex');
    return this.timingSafeHexCompare(input.signature, expectedSignature);
  }

  async parseWebhookEvent(input: { rawBody: Buffer; providerCode: string }): Promise<PaymentProviderWebhookEvent> {
    const payload = this.parseJsonPayload(input.rawBody);
    return {
      providerCode: input.providerCode,
      providerEventId: this.readString(payload.providerEventId) ?? `sandbox_${Date.now()}`,
      eventType: this.readString(payload.eventType) ?? 'payment.unknown',
      partnerId: this.readString(payload.partnerId) ?? '00000000-0000-0000-0000-000000000000',
      transactionId: this.readString(payload.transactionId) ?? '00000000-0000-0000-0000-000000000000',
      paymentInstructionId:
        this.readString(payload.paymentInstructionId) ?? '00000000-0000-0000-0000-000000000000',
      instructionType: this.normalizeInstructionType(payload.instructionType),
      instructionStatus: this.mapToInternalStatus(this.readString(payload.instructionStatus)),
      providerReference: this.readString(payload.providerReference),
      amountMinor: this.parseAmountMinor(payload.amountMinor),
      currency: this.parseCurrency(payload.currency),
      occurredAt: this.readString(payload.occurredAt) ?? new Date().toISOString(),
      reason: this.readString(payload.reason),
      rawPayload: payload,
    };
  }

  async fetchPaymentStatus(input: PaymentProviderStatusQueryInput): Promise<ProviderTransactionStatus> {
    return this.getTransactionStatus(input);
  }

  mapProviderStatusToInternalStatus(providerStatus: string | undefined): PaymentInstructionStatus {
    return this.mapToInternalStatus(providerStatus);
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
    const reference = (input.providerReference ?? input.idempotencyKey ?? '').toLowerCase();

    if (!reference) {
      return {
        status: 'UNKNOWN',
        reason: 'Referencia ausente para consulta no SANDBOX_PSP.',
      };
    }

    if (reference.includes('notfound') || reference.includes('missing')) {
      return {
        status: 'NOT_FOUND',
        reason: 'Transacao nao encontrada no SANDBOX_PSP.',
      };
    }

    if (reference.includes('failed') || reference.includes('reject') || reference.includes('insufficient')) {
      return {
        status: 'FAILED',
        reason: 'Transacao recusada pelo SANDBOX_PSP.',
      };
    }

    if (reference.includes('processing') || reference.includes('pending')) {
      return {
        status: 'PROCESSING',
        reason: 'Transacao ainda em processamento no SANDBOX_PSP.',
      };
    }

    if (
      reference.includes('unknown') ||
      reference.includes('timeout') ||
      reference.includes('5xx') ||
      reference.includes('servererror') ||
      reference.includes('ratelimit') ||
      reference.includes('rate-limit') ||
      reference.includes('throttle')
    ) {
      return {
        status: 'UNKNOWN',
        reason: 'Estado indefinido no SANDBOX_PSP.',
      };
    }

    return {
      status: 'SUCCEEDED',
      providerReference: input.providerReference ?? `${this.providerCode.toLowerCase()}_${input.transactionId}`,
      amountMinor: undefined,
      currency: undefined,
      raw: {
        provider: this.providerCode,
        sandbox: true,
      },
    };
  }

  private buildCommandResult(
    operation: 'deposit' | 'release' | 'refund',
    input: PaymentProviderCommandInput,
  ): PaymentProviderCommandResult {
    return {
      success: true,
      providerReference: `${this.providerCode.toLowerCase()}_${operation}_${input.transactionId}`,
      rawResponse: {
        operation,
        provider: this.providerCode,
        partnerId: input.partnerId,
        sandbox: true,
      },
    };
  }

  private normalizeInstructionType(value: unknown): PaymentProviderWebhookEvent['instructionType'] {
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

  private mapToInternalStatus(providerStatus: string | undefined): PaymentInstructionStatus {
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

  private parseJsonPayload(rawBody: Buffer): Record<string, unknown> {
    const raw = rawBody.toString('utf8').trim();
    if (!raw) {
      return {};
    }

    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return { rawBody: raw };
    }
  }

  private readString(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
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
}
