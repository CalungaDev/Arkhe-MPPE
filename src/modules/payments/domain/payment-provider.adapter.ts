import {
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  PaymentProviderStatusQueryInput,
  ProviderTransactionStatus,
} from './payment-provider.types';
import { PaymentInstructionStatus } from '@prisma/client';

export interface PaymentProviderAdapter {
  providerCode: string;

  createPaymentInstruction(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult>;
  releasePayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult>;
  refundPayment(input: PaymentProviderCommandInput): Promise<PaymentProviderCommandResult>;
  verifyWebhookSignature(input: PaymentProviderWebhookSignatureInput): Promise<boolean>;
  parseWebhookEvent(input: { rawBody: Buffer; providerCode: string }): Promise<PaymentProviderWebhookEvent>;
  fetchPaymentStatus(input: PaymentProviderStatusQueryInput): Promise<ProviderTransactionStatus>;
  mapProviderStatusToInternalStatus(providerStatus: string | undefined): PaymentInstructionStatus;
}
