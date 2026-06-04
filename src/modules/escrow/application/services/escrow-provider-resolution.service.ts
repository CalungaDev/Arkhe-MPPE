import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';
import { PaymentProviderRegistry } from '../../../payments/application/payment-provider-registry.service';
import { EscrowStrategy } from '../../domain/escrow-strategy';

@Injectable()
export class EscrowProviderResolutionService {
  constructor(private readonly paymentProviderRegistry: PaymentProviderRegistry) {}

  async resolveReleaseProviderCodeInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partnerId: string;
      transaction: {
        id: string;
        metadata: Prisma.JsonValue | null;
      };
      requestedProviderCode?: string;
    },
  ): Promise<string> {
    const normalizedRequested = input.requestedProviderCode?.trim().toUpperCase();
    const latestInstruction = await tx.paymentInstruction.findFirst({
      where: {
        partnerId: input.partnerId,
        transactionId: input.transaction.id,
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    if (latestInstruction?.providerCode) {
      if (normalizedRequested && normalizedRequested !== latestInstruction.providerCode) {
        throw new DomainError(
          'ESCROW_PROVIDER_MISMATCH',
          `O escrow ja esta vinculado ao provedor ${latestInstruction.providerCode}; nao e permitido solicitar ${normalizedRequested}.`,
        );
      }

      return this.resolveProviderCodeForPartnerInTransaction(tx, input.partnerId, latestInstruction.providerCode);
    }

    const providerFromTransaction = this.extractProviderCodeFromTransactionMetadata(input.transaction.metadata);
    if (providerFromTransaction) {
      if (normalizedRequested && normalizedRequested !== providerFromTransaction) {
        throw new DomainError(
          'ESCROW_PROVIDER_MISMATCH',
          `O escrow ja esta vinculado ao provedor ${providerFromTransaction}; nao e permitido solicitar ${normalizedRequested}.`,
        );
      }

      return this.resolveProviderCodeForPartnerInTransaction(tx, input.partnerId, providerFromTransaction);
    }

    if (input.requestedProviderCode?.trim()) {
      return this.resolveProviderCodeForPartnerInTransaction(tx, input.partnerId, input.requestedProviderCode);
    }

    return this.resolveProviderCodeForPartnerInTransaction(tx, input.partnerId, undefined);
  }

  async resolveProviderCodeForPartnerInTransaction(
    tx: Prisma.TransactionClient,
    partnerId: string,
    requestedProviderCode: string | undefined,
  ): Promise<string> {
    const normalizedRequested = requestedProviderCode?.trim().toUpperCase();
    const partner = await tx.partner.findUnique({
      where: { id: partnerId },
      select: {
        id: true,
        defaultProviderCode: true,
      },
    });

    if (!partner) {
      throw new DomainError('PARTNER_NOT_FOUND', 'Parceiro nao encontrado para selecao de provedor.');
    }

    const partnerProviders = await tx.partnerPaymentProvider.findMany({
      where: {
        partnerId,
        status: 'ACTIVE',
      },
      select: {
        providerCode: true,
      },
    });

    const activeProviderCodes = new Set(partnerProviders.map((item) => item.providerCode.toUpperCase()));

    if (normalizedRequested) {
      if (!activeProviderCodes.has(normalizedRequested)) {
        throw new DomainError(
          'PARTNER_PROVIDER_REQUIRED',
          `Provedor ${normalizedRequested} nao esta ativo para este parceiro.`,
        );
      }

      this.assertProviderRegistered(normalizedRequested);
      return normalizedRequested;
    }

    const defaultProviderCode = partner.defaultProviderCode?.trim().toUpperCase();
    if (defaultProviderCode) {
      if (!activeProviderCodes.has(defaultProviderCode)) {
        throw new DomainError(
          'PARTNER_PROVIDER_REQUIRED',
          `Provedor default ${defaultProviderCode} nao esta ativo para este parceiro.`,
        );
      }

      this.assertProviderRegistered(defaultProviderCode);
      return defaultProviderCode;
    }

    if (activeProviderCodes.size === 1) {
      const [singleProviderCode] = Array.from(activeProviderCodes);
      this.assertProviderRegistered(singleProviderCode);
      return singleProviderCode;
    }

    if (activeProviderCodes.size > 1) {
      throw new DomainError(
        'PARTNER_PROVIDER_REQUIRED',
        'Parceiro com multiplos provedores ativos exige providerCode explicito.',
      );
    }

    throw new DomainError(
      'PARTNER_PROVIDER_REQUIRED',
      'Nenhum provedor de pagamento ativo configurado para este parceiro.',
    );
  }

  mergeProviderCodeIntoMetadata(
    metadata: Record<string, unknown> | undefined,
    providerCode: string,
    strategy: EscrowStrategy,
  ): Record<string, unknown> {
    return {
      ...(metadata ?? {}),
      providerCode,
      escrowStrategy: strategy,
    };
  }

  extractProviderCodeFromTransactionMetadata(
    metadata: Prisma.JsonValue | null,
  ): string | undefined {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      return undefined;
    }

    const providerCode = (metadata as Record<string, unknown>).providerCode;
    if (typeof providerCode !== 'string') {
      return undefined;
    }

    const normalized = providerCode.trim().toUpperCase();
    return normalized.length ? normalized : undefined;
  }

  private assertProviderRegistered(providerCode: string): void {
    this.paymentProviderRegistry.get(providerCode);
  }
}
