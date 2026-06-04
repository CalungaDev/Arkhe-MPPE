import { DomainError } from '../../../common/errors/domain-error';
import { PaymentProviderRegistry } from './payment-provider-registry.service';

describe('PaymentProviderRegistry', () => {
  it('deve retornar o adapter correto pelo providerCode', () => {
    const registry = new PaymentProviderRegistry();
    const adapter = {
      providerCode: 'SANDBOX_PSP',
      createPaymentInstruction: jest.fn(),
      releasePayment: jest.fn(),
      refundPayment: jest.fn(),
      verifyWebhookSignature: jest.fn(),
      parseWebhookEvent: jest.fn(),
      fetchPaymentStatus: jest.fn(),
      mapProviderStatusToInternalStatus: jest.fn(),
    };

    registry.register(adapter as never);

    expect(registry.get('sandbox_psp')).toBe(adapter);
  });

  it('deve lancar erro para provider nao suportado', () => {
    const registry = new PaymentProviderRegistry();

    expect(() => registry.get('NOT_SUPPORTED')).toThrow(DomainError);
  });
});
