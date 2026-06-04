import { PaymentProviderAdapter as PaymentProviderAdapterContract } from '../../modules/payments/domain/payment-provider.adapter';
import {
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  PaymentProviderStatusQueryInput,
  ProviderTransactionStatus,
} from '../../modules/payments/domain/payment-provider.types';

export {
  PaymentProviderCommandInput,
  PaymentProviderCommandResult,
  PaymentProviderWebhookEvent,
  PaymentProviderWebhookSignatureInput,
  PaymentProviderStatusQueryInput,
  ProviderTransactionStatus,
};

export type PaymentProviderStatusResult = ProviderTransactionStatus;
export type PaymentProviderStatus = ProviderTransactionStatus['status'];

export interface PaymentProviderAdapter extends PaymentProviderAdapterContract {}
