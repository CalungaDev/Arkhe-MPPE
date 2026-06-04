import { PaymentInstructionStatus } from '@prisma/client';

export type PaymentInstructionKind = 'DEPOSIT' | 'RELEASE' | 'REFUND';

export type PaymentProviderCommandInput = {
  partnerId: string;
  paymentInstructionId: string;
  transactionId: string;
  amountMinor: bigint;
  currency: string;
  idempotencyKey: string;
  providerReference?: string;
};

export type PaymentProviderCommandResult = {
  success: boolean;
  providerReference: string;
  rawResponse?: Record<string, unknown>;
  failureCode?: string;
  failureMessage?: string;
};

export type PaymentProviderWebhookEvent = {
  providerCode: string;
  providerEventId: string;
  eventType: string;
  partnerId: string;
  transactionId: string;
  paymentInstructionId: string;
  instructionType: PaymentInstructionKind;
  instructionStatus: PaymentInstructionStatus;
  providerReference?: string;
  amountMinor: bigint;
  currency: string;
  occurredAt: string;
  reason?: string;
  rawPayload?: Record<string, unknown>;
};

export type PaymentProviderWebhookSignatureInput = {
  rawBody: Buffer;
  timestamp: string;
  signature: string;
  secret: string;
};

export type ProviderTransactionStatus = {
  providerReference?: string;
  status: 'SUCCEEDED' | 'FAILED' | 'PROCESSING' | 'NOT_FOUND' | 'UNKNOWN';
  amountMinor?: bigint;
  currency?: string;
  reason?: string;
  raw?: Record<string, unknown>;
};

export type PaymentProviderStatusQueryInput = {
  partnerId: string;
  providerCode: string;
  transactionId: string;
  instructionType: PaymentInstructionKind;
  providerReference?: string;
  idempotencyKey?: string;
  paymentInstructionId?: string;
};
