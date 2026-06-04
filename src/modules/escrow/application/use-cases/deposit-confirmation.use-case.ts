import { Injectable, Logger } from '@nestjs/common';
import { AuditActorType, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { withSerializableRetry } from '../../../../common/database/with-serializable-retry';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { PaymentInstructionOrchestrator } from '../services/payment-instruction-orchestrator.service';
import { PrismaService } from '../../../../prisma/prisma.service';
import { buildDomainLog } from '../../../../common/observability/observability-log.util';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class DepositConfirmationUseCase {
  private readonly logger = new Logger(DepositConfirmationUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentInstructionOrchestrator: PaymentInstructionOrchestrator,
  ) {}

  async execute(input: {
    partner: CurrentPartner;
    transactionId: string;
    paymentInstructionId: string;
    instructionStatus: PaymentInstructionStatus;
    providerCode: string;
    amountMinor?: bigint;
    currency?: string;
    providerReference?: string;
    reason?: string;
    context: RequestContext;
    actorId: string;
  }) {
    return withSerializableRetry(
      () =>
        this.prisma.$transaction(
          (tx) =>
            this.paymentInstructionOrchestrator.applyPaymentInstructionResultWithinTransaction(tx, {
              partner: input.partner,
              transactionId: input.transactionId,
              paymentInstructionId: input.paymentInstructionId,
              instructionType: PaymentInstructionType.DEPOSIT,
              providerStatus: input.instructionStatus,
              providerCode: input.providerCode,
              amountMinor: input.amountMinor,
              currency: input.currency,
              providerReference: input.providerReference,
              reason: input.reason,
              context: input.context,
              actorType: AuditActorType.WEBHOOK,
              actorId: input.actorId,
              source: 'PSP_WEBHOOK',
            }),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      {
        onRetry: ({ attempt, delayMs }) => {
          this.logger.warn(
            buildDomainLog({
              operation: 'depositConfirmation',
              action: 'reexecutar transacao serializavel',
              entity: 'payment_instruction',
              result: 'reexecucao',
              reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
              message: 'Retry de transacao serializavel executado.',
            }),
          );
        },
        onExhausted: ({ attempts, error }) => {
          this.logger.error(
            buildDomainLog({
              operation: 'depositConfirmation',
              action: 'reexecutar transacao serializavel',
              entity: 'payment_instruction',
              result: 'falha',
              reason: `Retries esgotados apos ${attempts} tentativa(s).`,
              errorCode: error.code,
              message: 'Retries serializaveis esgotados.',
            }),
          );
        },
      },
    );
  }

  async executeWithinTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      paymentInstructionId: string;
      instructionStatus: PaymentInstructionStatus;
      providerCode: string;
      amountMinor?: bigint;
      currency?: string;
      providerReference?: string;
      reason?: string;
      context: RequestContext;
      actorId: string;
    },
  ) {
    return this.paymentInstructionOrchestrator.applyPaymentInstructionResultWithinTransaction(tx, {
      partner: input.partner,
      transactionId: input.transactionId,
      paymentInstructionId: input.paymentInstructionId,
      instructionType: PaymentInstructionType.DEPOSIT,
      providerStatus: input.instructionStatus,
      providerCode: input.providerCode,
      amountMinor: input.amountMinor,
      currency: input.currency,
      providerReference: input.providerReference,
      reason: input.reason,
      context: input.context,
      actorType: AuditActorType.WEBHOOK,
      actorId: input.actorId,
      source: 'PSP_WEBHOOK',
    });
  }
}
