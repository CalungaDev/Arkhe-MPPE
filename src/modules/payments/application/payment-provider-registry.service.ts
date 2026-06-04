import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../common/errors/domain-error';
import { PaymentProviderAdapter } from '../domain/payment-provider.adapter';

@Injectable()
export class PaymentProviderRegistry {
  private readonly adapters = new Map<string, PaymentProviderAdapter>();

  register(adapter: PaymentProviderAdapter): void {
    this.adapters.set(adapter.providerCode.toUpperCase(), adapter);
  }

  get(providerCode: string): PaymentProviderAdapter {
    const adapter = this.adapters.get(providerCode.toUpperCase());
    if (!adapter) {
      throw new DomainError(
        'PAYMENT_PROVIDER_UNSUPPORTED',
        `Provedor de pagamento nao suportado: ${providerCode}.`,
      );
    }

    return adapter;
  }

  listProviderCodes(): string[] {
    return Array.from(this.adapters.keys());
  }
}
