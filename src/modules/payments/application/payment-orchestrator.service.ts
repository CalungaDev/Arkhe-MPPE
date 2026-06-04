import { Injectable } from '@nestjs/common';
import { PaymentInstructionType } from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentProviderCommandResult, ProviderTransactionStatus } from '../domain/payment-provider.types';
import { PaymentProviderRegistry } from './payment-provider-registry.service';

@Injectable()
export class PaymentOrchestratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentProviderRegistry: PaymentProviderRegistry,
  ) {}

  async resolveProviderCodeForPartner(input: {
    partnerId: string;
    requestedProviderCode?: string;
  }): Promise<string> {
    const requestedProviderCode = input.requestedProviderCode?.trim().toUpperCase();
    const partner = await this.prisma.partner.findUnique({
      where: { id: input.partnerId },
      select: {
        id: true,
        defaultProviderCode: true,
      },
    });

    if (!partner) {
      throw new DomainError('PARTNER_NOT_FOUND', 'Parceiro nao encontrado para resolucao de provedor.');
    }

    const partnerProviders = await this.prisma.partnerPaymentProvider.findMany({
      where: {
        partnerId: input.partnerId,
        status: 'ACTIVE',
      },
      select: {
        providerCode: true,
      },
    });

    const activeProviders = new Set(partnerProviders.map((row) => row.providerCode.toUpperCase()));

    if (requestedProviderCode) {
      if (activeProviders.size > 0 && !activeProviders.has(requestedProviderCode)) {
        throw new DomainError(
          'PARTNER_PROVIDER_DISABLED',
          `Provedor ${requestedProviderCode} nao esta ativo para este parceiro.`,
        );
      }

      this.paymentProviderRegistry.get(requestedProviderCode);
      return requestedProviderCode;
    }

    const defaultProviderCode = partner.defaultProviderCode?.trim().toUpperCase();
    if (defaultProviderCode) {
      if (activeProviders.size > 0 && !activeProviders.has(defaultProviderCode)) {
        throw new DomainError(
          'PARTNER_DEFAULT_PROVIDER_DISABLED',
          `Provedor default ${defaultProviderCode} nao esta ativo para este parceiro.`,
        );
      }

      this.paymentProviderRegistry.get(defaultProviderCode);
      return defaultProviderCode;
    }

    if (activeProviders.size === 1) {
      const [singleProviderCode] = Array.from(activeProviders);
      this.paymentProviderRegistry.get(singleProviderCode);
      return singleProviderCode;
    }

    if (activeProviders.size > 1) {
      throw new DomainError(
        'PARTNER_PROVIDER_REQUIRED',
        'Parceiro possui multiplos provedores ativos. Informe providerCode na criacao do escrow.',
      );
    }

    throw new DomainError(
      'PARTNER_PROVIDER_REQUIRED',
      'Nenhum provedor de pagamento ativo configurado para este parceiro.',
    );
  }

  async dispatchInstruction(input: {
    providerCode: string;
    partnerId: string;
    paymentInstructionId: string;
    transactionId: string;
    instructionType: PaymentInstructionType;
    amountMinor: bigint;
    currency: string;
    idempotencyKey: string;
    providerReference?: string;
  }): Promise<PaymentProviderCommandResult> {
    await this.assertProviderAllowedForPartner(input.partnerId, input.providerCode);

    const adapter = this.paymentProviderRegistry.get(input.providerCode);
    const commandInput = {
      partnerId: input.partnerId,
      paymentInstructionId: input.paymentInstructionId,
      transactionId: input.transactionId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      idempotencyKey: input.idempotencyKey,
      providerReference: input.providerReference,
    };

    switch (input.instructionType) {
      case PaymentInstructionType.DEPOSIT:
        return this.callCreatePaymentInstruction(adapter, commandInput);
      case PaymentInstructionType.RELEASE:
        return this.callReleasePayment(adapter, commandInput);
      case PaymentInstructionType.REFUND:
        return this.callRefundPayment(adapter, commandInput);
      default:
        throw new DomainError(
          'PAYMENT_INSTRUCTION_TYPE_UNSUPPORTED',
          `Tipo de instrucao nao suportado para dispatch: ${input.instructionType}.`,
        );
    }
  }

  async getTransactionStatus(input: {
    providerCode: string;
    partnerId: string;
    transactionId: string;
    instructionType: PaymentInstructionType;
    paymentInstructionId?: string;
    providerReference?: string;
    idempotencyKey?: string;
  }): Promise<ProviderTransactionStatus> {
    await this.assertProviderAllowedForPartner(input.partnerId, input.providerCode);

    const adapter = this.paymentProviderRegistry.get(input.providerCode);

    return this.callFetchPaymentStatus(adapter, {
      partnerId: input.partnerId,
      providerCode: input.providerCode,
      transactionId: input.transactionId,
      instructionType: input.instructionType,
      paymentInstructionId: input.paymentInstructionId,
      providerReference: input.providerReference,
      idempotencyKey: input.idempotencyKey,
    });
  }

  private callCreatePaymentInstruction(
    adapter: {
      createPaymentInstruction: (input: {
        partnerId: string;
        paymentInstructionId: string;
        transactionId: string;
        amountMinor: bigint;
        currency: string;
        idempotencyKey: string;
        providerReference?: string;
      }) => Promise<PaymentProviderCommandResult>;
    },
    input: {
      partnerId: string;
      paymentInstructionId: string;
      transactionId: string;
      amountMinor: bigint;
      currency: string;
      idempotencyKey: string;
      providerReference?: string;
    },
  ): Promise<PaymentProviderCommandResult> {
    return adapter.createPaymentInstruction(input);
  }

  private callReleasePayment(
    adapter: {
      releasePayment: (input: {
        partnerId: string;
        paymentInstructionId: string;
        transactionId: string;
        amountMinor: bigint;
        currency: string;
        idempotencyKey: string;
        providerReference?: string;
      }) => Promise<PaymentProviderCommandResult>;
    },
    input: {
      partnerId: string;
      paymentInstructionId: string;
      transactionId: string;
      amountMinor: bigint;
      currency: string;
      idempotencyKey: string;
      providerReference?: string;
    },
  ): Promise<PaymentProviderCommandResult> {
    return adapter.releasePayment(input);
  }

  private callRefundPayment(
    adapter: {
      refundPayment: (input: {
        partnerId: string;
        paymentInstructionId: string;
        transactionId: string;
        amountMinor: bigint;
        currency: string;
        idempotencyKey: string;
        providerReference?: string;
      }) => Promise<PaymentProviderCommandResult>;
    },
    input: {
      partnerId: string;
      paymentInstructionId: string;
      transactionId: string;
      amountMinor: bigint;
      currency: string;
      idempotencyKey: string;
      providerReference?: string;
    },
  ): Promise<PaymentProviderCommandResult> {
    return adapter.refundPayment(input);
  }

  private callFetchPaymentStatus(
    adapter: {
      fetchPaymentStatus: (input: {
        providerCode: string;
        partnerId: string;
        transactionId: string;
        instructionType: PaymentInstructionType;
        paymentInstructionId?: string;
        providerReference?: string;
        idempotencyKey?: string;
      }) => Promise<ProviderTransactionStatus>;
    },
    input: {
      providerCode: string;
      partnerId: string;
      transactionId: string;
      instructionType: PaymentInstructionType;
      paymentInstructionId?: string;
      providerReference?: string;
      idempotencyKey?: string;
    },
  ): Promise<ProviderTransactionStatus> {
    return adapter.fetchPaymentStatus(input);
  }

  private async assertProviderAllowedForPartner(partnerId: string, providerCode: string): Promise<void> {
    const normalizedProviderCode = providerCode.trim().toUpperCase();

    const hasConfig = await this.prisma.partnerPaymentProvider.count({
      where: {
        partnerId,
      },
    });

    if (!hasConfig) {
      throw new DomainError(
        'PARTNER_PROVIDER_REQUIRED',
        'Nenhum provedor de pagamento ativo configurado para este parceiro.',
      );
    }

    const active = await this.prisma.partnerPaymentProvider.findFirst({
      where: {
        partnerId,
        providerCode: normalizedProviderCode,
        status: 'ACTIVE',
      },
      select: {
        id: true,
      },
    });

    if (!active) {
      throw new DomainError(
        'PARTNER_PROVIDER_DISABLED',
        `Provedor ${normalizedProviderCode} nao esta ativo para este parceiro.`,
      );
    }
  }
}
