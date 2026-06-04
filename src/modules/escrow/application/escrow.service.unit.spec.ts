import { DomainError } from '../../../common/errors/domain-error';
import { PaymentProviderRegistry } from '../../payments/application/payment-provider-registry.service';
import { EscrowProviderResolutionService } from './services/escrow-provider-resolution.service';
import { EscrowService } from './escrow.service';

describe('EscrowService Unit', () => {
  const noop = {} as never;
  const ledgerPostingService = {
    extractArkheFeeMinor: jest.fn((metadata: unknown, amountMinor: bigint) => {
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        return 0n;
      }

      const objectMetadata = metadata as Record<string, unknown>;
      const rawFeeMinor = objectMetadata.arkheFeeMinor ?? objectMetadata.feeArkheMinor ?? objectMetadata.feeMinor;

      if (typeof rawFeeMinor === 'string' && /^[0-9]+$/.test(rawFeeMinor)) {
        const parsed = BigInt(rawFeeMinor);
        return parsed > amountMinor ? amountMinor : parsed;
      }

      if (typeof rawFeeMinor === 'number' && Number.isInteger(rawFeeMinor) && rawFeeMinor >= 0) {
        const parsed = BigInt(rawFeeMinor);
        return parsed > amountMinor ? amountMinor : parsed;
      }

      return 0n;
    }),
  };

  const service = new EscrowService(
    noop,
    noop,
    noop,
    noop,
    ledgerPostingService as never,
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );

  const providerResolutionService = new EscrowProviderResolutionService({
    get: jest.fn((providerCode: string) => ({ providerCode })),
  } as unknown as PaymentProviderRegistry);

  describe('idempotency hash', () => {
    it('deve gerar o mesmo hash para o mesmo payload', () => {
      const dtoA = {
        externalReference: 'ORDER-1',
        amountMinor: '1000',
        currency: 'AOA',
        buyerReference: 'buyer-1',
        sellerReference: 'seller-1',
        description: 'teste',
        expiresAt: '2026-04-30T00:00:00.000Z',
        metadata: {
          a: '1',
          b: '2',
        },
      };

      const dtoB = { ...dtoA };

      const hashA = (service as any).hashCreateEscrowRequest(dtoA);
      const hashB = (service as any).hashCreateEscrowRequest(dtoB);

      expect(hashA).toBe(hashB);
    });

    it('deve gerar hash diferente quando payload muda', () => {
      const base = {
        externalReference: 'ORDER-1',
        amountMinor: '1000',
        currency: 'AOA',
        buyerReference: 'buyer-1',
        sellerReference: 'seller-1',
      };

      const hashA = (service as any).hashCreateEscrowRequest(base);
      const hashB = (service as any).hashCreateEscrowRequest({
        ...base,
        amountMinor: '1001',
      });

      expect(hashA).not.toBe(hashB);
    });
  });

  describe('fee calculation', () => {
    it('deve extrair feeMinor de metadata string', () => {
      const fee = (service as any).extractArkheFeeMinor({ arkheFeeMinor: '150' }, 1000n);
      expect(fee).toBe(150n);
    });

    it('deve limitar fee ao valor total da transacao', () => {
      const fee = (service as any).extractArkheFeeMinor({ feeArkheMinor: '5000' }, 1000n);
      expect(fee).toBe(1000n);
    });

    it('deve retornar zero para metadata invalida', () => {
      expect((service as any).extractArkheFeeMinor(null, 1000n)).toBe(0n);
      expect((service as any).extractArkheFeeMinor({ arkheFeeMinor: '-1' }, 1000n)).toBe(0n);
      expect((service as any).extractArkheFeeMinor({ arkheFeeMinor: 'abc' }, 1000n)).toBe(0n);
    });
  });

  describe('release provider resolution', () => {
    it('deve usar o provider da PaymentInstruction mais recente quando consistente', async () => {
      const tx = {
        paymentInstruction: {
          findFirst: jest.fn(async () => ({
            providerCode: 'SANDBOX_PSP',
          })),
        },
        partner: {
          findUnique: jest.fn(async () => ({
            id: 'partner-1',
            defaultProviderCode: 'SANDBOX_PSP',
          })),
        },
        partnerPaymentProvider: {
          findMany: jest.fn(async () => [
            {
              providerCode: 'SANDBOX_PSP',
            },
          ]),
        },
      };

      const providerCode = await providerResolutionService.resolveReleaseProviderCodeInTransaction(tx as never, {
        partnerId: 'partner-1',
        transaction: {
          id: 'trx-1',
          metadata: {
            providerCode: 'SANDBOX_PSP',
          },
        },
        requestedProviderCode: 'SANDBOX_PSP',
      });

      expect(providerCode).toBe('SANDBOX_PSP');
      expect((tx.paymentInstruction.findFirst as jest.Mock).mock.calls.length).toBe(1);
    });

    it('deve falhar quando o request tenta trocar o provider ja vinculado ao escrow', async () => {
      const tx = {
        paymentInstruction: {
          findFirst: jest.fn(async () => ({
            providerCode: 'SANDBOX_PSP',
          })),
        },
        partner: {
          findUnique: jest.fn(),
        },
        partnerPaymentProvider: {
          findMany: jest.fn(),
        },
      };

      await expect(
        providerResolutionService.resolveReleaseProviderCodeInTransaction(tx as never, {
          partnerId: 'partner-1',
          transaction: {
            id: 'trx-1',
            metadata: {
              providerCode: 'SANDBOX_PSP',
            },
          },
          requestedProviderCode: 'PROVIDER_CORE_01',
        }),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it('deve falhar com erro claro quando partner nao possui provider configurado', async () => {
      const tx = {
        partner: {
          findUnique: jest.fn(async () => ({
            id: 'partner-1',
            defaultProviderCode: null,
          })),
        },
        partnerPaymentProvider: {
          findMany: jest.fn(async () => []),
        },
      };

      await expect(
        providerResolutionService.resolveProviderCodeForPartnerInTransaction(
          tx as never,
          'partner-1',
          undefined,
        ),
      ).rejects.toBeInstanceOf(DomainError);
    });
  });
});
