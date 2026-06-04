import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  AuditActorType,
  EscrowStatus,
  OutboxEventStatus,
  PaymentInstruction,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from '@prisma/client';
import { withSerializableRetry } from '../../../../common/database/with-serializable-retry';
import { DomainError } from '../../../../common/errors/domain-error';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { OUTBOX_EVENT_PAYMENT_INSTRUCTION_DISPATCH } from '../../../../common/constants/outbox-event-types';
import { PrismaService } from '../../../../prisma/prisma.service';
import { mapInstructionToEscrowStatus } from '../../domain/state-machine/payment-instruction-to-escrow-status';
import { EscrowTransitionService, EscrowTransitionSource } from './escrow-transition.service';
import { EscrowProviderResolutionService } from './escrow-provider-resolution.service';
import { buildDomainLog } from '../../../../common/observability/observability-log.util';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class PaymentInstructionOrchestrator {
  private readonly logger = new Logger(PaymentInstructionOrchestrator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
  ) {}

  async createInstructionInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partnerId: string;
      transactionId: string;
      type: PaymentInstructionType;
      amountMinor: bigint;
      currency: string;
      providerCode: string;
      idempotencyKey: string;
    },
  ): Promise<PaymentInstruction> {
    const createdInstruction = await tx.paymentInstruction.create({
      data: {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        type: input.type,
        amountMinor: input.amountMinor,
        currency: input.currency,
        status: PaymentInstructionStatus.PENDING,
        providerCode: input.providerCode,
        idempotencyKey: input.idempotencyKey,
      },
    });

    await tx.outboxEvent.create({
      data: {
        partnerId: input.partnerId,
        transactionId: input.transactionId,
        aggregateType: 'PAYMENT_INSTRUCTION',
        aggregateId: createdInstruction.id,
        eventType: OUTBOX_EVENT_PAYMENT_INSTRUCTION_DISPATCH,
        payload: {
          paymentInstructionId: createdInstruction.id,
        } as Prisma.InputJsonValue,
        status: OutboxEventStatus.PENDING,
      },
    });

    return createdInstruction;
  }

  async applyPaymentInstructionResult(input: {
    partner: CurrentPartner;
    transactionId: string;
    paymentInstructionId: string;
    instructionType: PaymentInstructionType;
    providerStatus: PaymentInstructionStatus;
    providerCode?: string;
    amountMinor?: bigint;
    currency?: string;
    providerReference?: string;
    reason?: string;
    context: RequestContext;
    actorType: AuditActorType;
    actorId: string;
    source: EscrowTransitionSource;
  }) {
    return withSerializableRetry(
      () =>
        this.prisma.$transaction(
          (tx) => this.applyPaymentInstructionResultWithinTransaction(tx, input),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      {
        onRetry: ({ attempt, delayMs }) => {
          this.logger.warn(
            buildDomainLog({
              operation: 'applyPaymentInstructionResult',
              action: 'reexecutar transacao serializavel',
              entity: 'payment_instruction',
              result: 'reexecucao',
              reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
              partnerId: input.partner.id,
              transactionId: input.transactionId,
              instructionId: input.paymentInstructionId,
              providerCode: input.providerCode ?? null,
              message: 'Retry de transacao serializavel executado.',
            }),
          );
        },
        onExhausted: ({ attempts, error }) => {
          this.logger.error(
            buildDomainLog({
              operation: 'applyPaymentInstructionResult',
              action: 'reexecutar transacao serializavel',
              entity: 'payment_instruction',
              result: 'falha',
              reason: `Retries esgotados apos ${attempts} tentativa(s).`,
              partnerId: input.partner.id,
              transactionId: input.transactionId,
              instructionId: input.paymentInstructionId,
              providerCode: input.providerCode ?? null,
              errorCode: error.code,
              message: 'Retries serializaveis esgotados.',
            }),
          );
        },
      },
    );
  }

  async applyPaymentInstructionResultWithinTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      paymentInstructionId: string;
      instructionType: PaymentInstructionType;
      providerStatus: PaymentInstructionStatus;
      providerCode?: string;
      amountMinor?: bigint;
      currency?: string;
      providerReference?: string;
      reason?: string;
      context: RequestContext;
      actorType: AuditActorType;
      actorId: string;
      source: EscrowTransitionSource;
    },
  ) {
    const instruction = await tx.paymentInstruction.findFirst({
      where: {
        id: input.paymentInstructionId,
        partnerId: input.partner.id,
        transactionId: input.transactionId,
      },
      include: {
        transaction: true,
      },
    });

    if (!instruction) {
      throw new DomainError('PAYMENT_INSTRUCTION_NOT_FOUND', 'Instrucao de pagamento nao encontrada.');
    }

    if (instruction.type !== input.instructionType) {
      throw new DomainError(
        'PAYMENT_INSTRUCTION_TYPE_MISMATCH',
        'Tipo da instrucao de pagamento nao corresponde ao resultado recebido.',
      );
    }

    this.assertPaymentInstructionProviderAndAmount(input, instruction);

    if (instruction.status === PaymentInstructionStatus.SUCCEEDED) {
      return instruction;
    }

    if (input.providerStatus === PaymentInstructionStatus.PROCESSING) {
      return tx.paymentInstruction.update({
        where: { id: instruction.id },
        data: {
          status: PaymentInstructionStatus.PROCESSING,
          providerReference: input.providerReference ?? instruction.providerReference,
          failureCode: null,
          failureMessage: null,
        },
      });
    }

    if (input.providerStatus === PaymentInstructionStatus.FAILED) {
      const failedInstruction = await tx.paymentInstruction.update({
        where: { id: instruction.id },
        data: {
          status: PaymentInstructionStatus.FAILED,
          providerReference: input.providerReference ?? instruction.providerReference,
          failureCode: 'PROVIDER_RESULT_FAILED',
          failureMessage: input.reason ?? 'Provedor reportou falha na instrucao de pagamento.',
        },
      });

      await this.escrowTransitionService.moveEscrowToFailureStatusIfNeeded(tx, {
        partner: input.partner,
        transaction: instruction.transaction,
        instructionType: instruction.type,
        actorType: input.actorType,
        actorId: input.actorId,
        source: input.source,
        reason: input.reason,
        context: input.context,
      });

      return failedInstruction;
    }

    if (input.providerStatus === PaymentInstructionStatus.UNKNOWN) {
      return tx.paymentInstruction.update({
        where: { id: instruction.id },
        data: {
          status: PaymentInstructionStatus.UNKNOWN,
          providerReference: input.providerReference ?? instruction.providerReference,
          failureCode: 'PROVIDER_RESULT_UNKNOWN',
          failureMessage: input.reason ?? 'Provedor reportou estado desconhecido para a instrucao de pagamento.',
        },
      });
    }

    if (input.providerStatus !== PaymentInstructionStatus.SUCCEEDED) {
      throw new DomainError(
        'PAYMENT_INSTRUCTION_RESULT_INVALID',
        'Estado de resultado do provedor nao suportado para aplicacao financeira.',
        { providerStatus: input.providerStatus },
      );
    }

    const updatedInstruction = await tx.paymentInstruction.update({
      where: { id: instruction.id },
      data: {
        status: PaymentInstructionStatus.SUCCEEDED,
        providerReference: input.providerReference ?? instruction.providerReference,
        failureCode: null,
        failureMessage: null,
      },
    });

    await this.escrowTransitionService.ensureFinancialPendingStatusBeforeFinalization(tx, {
      partner: input.partner,
      transactionId: instruction.transactionId,
      instructionType: instruction.type,
      currentStatus: instruction.transaction.status,
      actorType: input.actorType,
      actorId: input.actorId,
      source: input.source,
      context: input.context,
    });

    const refreshedTransaction = await tx.escrowTransaction.findUniqueOrThrow({
      where: { id: instruction.transactionId },
    });

    const nextEscrowStatus = mapInstructionToEscrowStatus(instruction.type);
    if (refreshedTransaction.status !== nextEscrowStatus) {
      await this.escrowTransitionService.transitionStatusWithinTransaction(tx, {
        partner: input.partner,
        transactionId: instruction.transactionId,
        toStatus: nextEscrowStatus,
        actorType: input.actorType,
        source: input.source,
        actorId: input.actorId,
        reason: input.reason ?? `Instrucao ${instruction.type} confirmada com sucesso pelo provedor (${input.actorId}).`,
        context: input.context,
      });
    }

    return updatedInstruction;
  }

  private assertPaymentInstructionProviderAndAmount(
    input: {
      providerCode?: string;
      amountMinor?: bigint;
      currency?: string;
      providerReference?: string;
    },
    instruction: {
      providerCode: string;
      providerReference: string | null;
      amountMinor: bigint;
      currency: string;
    },
  ): void {
    if (input.providerCode) {
      const normalizedProviderCode = input.providerCode.trim().toUpperCase();
      if (normalizedProviderCode !== instruction.providerCode) {
        throw new DomainError(
          'PAYMENT_INSTRUCTION_PROVIDER_MISMATCH',
          'Provedor do evento nao corresponde ao provedor esperado pela instrucao.',
          {
            expectedProviderCode: instruction.providerCode,
            receivedProviderCode: normalizedProviderCode,
          },
        );
      }
    }

    if (input.amountMinor !== undefined && input.amountMinor !== instruction.amountMinor) {
      throw new DomainError(
        'PAYMENT_INSTRUCTION_AMOUNT_MISMATCH',
        'Valor reportado pelo provedor nao corresponde ao valor esperado da instrucao.',
        {
          expectedAmountMinor: instruction.amountMinor.toString(),
          receivedAmountMinor: input.amountMinor.toString(),
        },
      );
    }

    if (input.currency !== undefined && input.currency.trim().toUpperCase() !== instruction.currency) {
      throw new DomainError(
        'PAYMENT_INSTRUCTION_CURRENCY_MISMATCH',
        'Moeda reportada pelo provedor nao corresponde a moeda esperada da instrucao.',
        {
          expectedCurrency: instruction.currency,
          receivedCurrency: input.currency,
        },
      );
    }

    if (
      instruction.providerReference &&
      input.providerReference &&
      input.providerReference.trim() !== instruction.providerReference
    ) {
      throw new DomainError(
        'PAYMENT_INSTRUCTION_REFERENCE_MISMATCH',
        'providerReference do evento nao corresponde ao providerReference ja consolidado.',
        {
          expectedProviderReference: instruction.providerReference,
          receivedProviderReference: input.providerReference,
        },
      );
    }
  }

  resolveReleaseProviderCodeInTransaction(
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
    return this.escrowProviderResolutionService.resolveReleaseProviderCodeInTransaction(tx, input);
  }
}
