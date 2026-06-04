import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  AuditAction,
  AuditActorType,
  EscrowStatus,
  OutboxEventStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from '@prisma/client';
import { createHash } from 'crypto';
import { withSerializableRetry } from '../../../../common/database/with-serializable-retry';
import { DomainError } from '../../../../common/errors/domain-error';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { OUTBOX_EVENT_ESCROW_STATUS_CHANGED } from '../../../../common/constants/outbox-event-types';
import { AuditService } from '../../../audit/audit.service';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EscrowProviderResolutionService } from './escrow-provider-resolution.service';
import { canTransition, assertEscrowTransition } from '../../domain/state-machine/escrow-state-machine';
import { assertActorCanTransition } from '../../domain/state-machine/escrow-transition-actor.guard';
import { EscrowStrategy, resolveEscrowStrategyFromMetadata } from '../../domain/escrow-strategy';
import { readPhysicalOtpMetadata } from '../../domain/metadata/physical-otp-metadata';
import { LedgerPostingService } from './ledger-posting.service';
import { buildDomainLog } from '../../../../common/observability/observability-log.util';

export type EscrowTransitionSource =
  | 'PARTNER_OPERATION'
  | 'PARTNER_REQUEST_RELEASE'
  | 'PARTNER_REQUEST_REFUND'
  | 'ADMIN_OPERATION'
  | 'ADMIN_DISPUTE_RELEASE'
  | 'ADMIN_DISPUTE_REFUND'
  | 'PSP_WEBHOOK'
  | 'SANDBOX_PSP'
  | 'PAYMENT_RECONCILIATION'
  | 'SYSTEM_AUTORELEASE'
  | 'SYSTEM_OPERATION';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class EscrowTransitionService {
  private readonly logger = new Logger(EscrowTransitionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerPostingService: LedgerPostingService,
    private readonly auditService: AuditService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
  ) {}

  async transitionStatus(input: {
    partner: CurrentPartner;
    transactionId: string;
    toStatus: EscrowStatus;
    deliveryOtp?: string;
    actorType: AuditActorType;
    source: EscrowTransitionSource;
    actorId?: string;
    reason?: string;
    auditMetadata?: Prisma.InputJsonValue;
    context: RequestContext;
  }) {
    return withSerializableRetry(
      () =>
        this.prisma.$transaction(
          (tx) => this.transitionStatusWithinTransaction(tx, input),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      {
        onRetry: ({ attempt, delayMs }) => {
          this.logger.warn(
            buildDomainLog({
              operation: 'transitionStatus',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
              result: 'reexecucao',
              reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
              partnerId: input.partner.id,
              transactionId: input.transactionId,
              message: 'Retry de transacao serializavel executado.',
            }),
          );
        },
        onExhausted: ({ attempts, error }) => {
          this.logger.error(
            buildDomainLog({
              operation: 'transitionStatus',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
              result: 'falha',
              reason: `Retries esgotados apos ${attempts} tentativa(s).`,
              partnerId: input.partner.id,
              transactionId: input.transactionId,
              errorCode: error.code,
              message: 'Retries serializaveis esgotados.',
            }),
          );
        },
      },
    );
  }

  async transitionStatusWithinTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      toStatus: EscrowStatus;
      deliveryOtp?: string;
      actorType: AuditActorType;
      source: EscrowTransitionSource;
      actorId?: string;
      reason?: string;
      auditMetadata?: Prisma.InputJsonValue;
      context: RequestContext;
    },
  ) {
    return this.transitionStatusInternal(tx, input);
  }

  async ensureFinancialPendingStatusBeforeFinalization(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      instructionType: PaymentInstructionType;
      currentStatus: EscrowStatus;
      actorType: AuditActorType;
      actorId: string;
      source: EscrowTransitionSource;
      context: RequestContext;
    },
  ): Promise<void> {
    const targetPendingStatus = this.getPendingStatusForInstruction(input.instructionType);
    if (!targetPendingStatus || input.currentStatus === targetPendingStatus) {
      return;
    }

    if (!canTransition(input.currentStatus, targetPendingStatus)) {
      return;
    }

    await this.transitionStatusWithinTransaction(tx, {
      partner: input.partner,
      transactionId: input.transactionId,
      toStatus: targetPendingStatus,
      actorType: input.actorType,
      source: input.source,
      actorId: input.actorId,
      reason: `Instrucao ${input.instructionType} entrou em estado financeiro pendente.`,
      context: input.context,
    });
  }

  async moveEscrowToFailureStatusIfNeeded(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transaction: {
        id: string;
        status: EscrowStatus;
      };
      instructionType: PaymentInstructionType;
      actorType: AuditActorType;
      actorId: string;
      source: EscrowTransitionSource;
      reason?: string;
      context: RequestContext;
    },
  ): Promise<void> {
    const failedStatus = this.getFailedStatusForInstruction(input.instructionType);
    if (!failedStatus || input.transaction.status === failedStatus) {
      return;
    }

    if (!canTransition(input.transaction.status, failedStatus)) {
      return;
    }

    await this.transitionStatusWithinTransaction(tx, {
      partner: input.partner,
      transactionId: input.transaction.id,
      toStatus: failedStatus,
      actorType: input.actorType,
      actorId: input.actorId,
      source: input.source,
      reason:
        input.reason ??
        `Instrucao ${input.instructionType} falhou e o escrow foi movido para estado de falha controlada.`,
      context: input.context,
    });
  }

  resolveTransitionActorForSource(
    source: EscrowTransitionSource,
    partnerId: string,
  ): {
    actorType: AuditActorType;
    actorId: string;
  } {
    switch (source) {
      case 'SYSTEM_AUTORELEASE':
      case 'SYSTEM_OPERATION':
        return {
          actorType: AuditActorType.SYSTEM,
          actorId: 'system',
        };
      case 'ADMIN_OPERATION':
      case 'ADMIN_DISPUTE_RELEASE':
      case 'ADMIN_DISPUTE_REFUND':
        return {
          actorType: AuditActorType.ADMIN,
          actorId: 'admin',
        };
      case 'PSP_WEBHOOK':
      case 'SANDBOX_PSP':
        return {
          actorType: AuditActorType.WEBHOOK,
          actorId: source,
        };
      case 'PAYMENT_RECONCILIATION':
        return {
          actorType: AuditActorType.SYSTEM,
          actorId: 'payment-reconciliation',
        };
      case 'PARTNER_OPERATION':
      case 'PARTNER_REQUEST_RELEASE':
      case 'PARTNER_REQUEST_REFUND':
      default:
        return {
          actorType: AuditActorType.PARTNER,
          actorId: partnerId,
        };
    }
  }

  private async transitionStatusInternal(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      toStatus: EscrowStatus;
      deliveryOtp?: string;
      actorType: AuditActorType;
      source: EscrowTransitionSource;
      actorId?: string;
      reason?: string;
      auditMetadata?: Prisma.InputJsonValue;
      context: RequestContext;
    },
  ) {
    const transaction = await tx.escrowTransaction.findFirst({
      where: {
        id: input.transactionId,
        partnerId: input.partner.id,
      },
    });

    if (!transaction) {
      throw new DomainError('ESCROW_NOT_FOUND', 'Transacao de escrow nao encontrada.');
    }

    if (transaction.status === EscrowStatus.DISPUTE && input.actorType === AuditActorType.PARTNER) {
      throw new DomainError(
        'ESCROW_DISPUTE_FROZEN',
        'Escrow em disputa: transicoes bloqueadas para o parceiro ate resolucao.',
        { status: transaction.status },
      );
    }

    if (transaction.status === input.toStatus) {
      throw new DomainError(
        'ESCROW_STATUS_UNCHANGED',
        'Transicao invalida: o estado de destino e igual ao estado atual.',
      );
    }

    const strategy = resolveEscrowStrategyFromMetadata(transaction.metadata);
    if (input.toStatus === EscrowStatus.DELIVERED && strategy === EscrowStrategy.PHYSICAL_OTP) {
      await this.assertPhysicalOtpValid(tx, transaction, input.deliveryOtp);
    }

    assertActorCanTransition({
      fromStatus: transaction.status,
      toStatus: input.toStatus,
      actorType: input.actorType,
      source: input.source,
    });

    assertEscrowTransition(transaction.status, input.toStatus);

    if (input.toStatus === EscrowStatus.COMPLETED) {
      const succeededReleaseInstruction = await tx.paymentInstruction.findFirst({
        where: {
          partnerId: input.partner.id,
          transactionId: transaction.id,
          type: PaymentInstructionType.RELEASE,
          status: PaymentInstructionStatus.SUCCEEDED,
        },
      });

      if (!succeededReleaseInstruction) {
        throw new DomainError(
          'ESCROW_COMPLETION_REQUIRES_RELEASE_CONFIRMATION',
          'Nao e permitido concluir o escrow sem confirmacao de RELEASE bem-sucedida.',
        );
      }
    }

    if (
      input.toStatus === EscrowStatus.FUNDS_SECURED ||
      input.toStatus === EscrowStatus.COMPLETED ||
      input.toStatus === EscrowStatus.REFUNDED
    ) {
      await this.assertFinancialConfirmationMatchesEscrow(tx, {
        partnerId: input.partner.id,
        transaction,
        targetStatus: input.toStatus,
      });
    }

    const finalStatuses: EscrowStatus[] = [EscrowStatus.COMPLETED, EscrowStatus.REFUNDED];
    if (finalStatuses.includes(transaction.status)) {
      throw new DomainError('ESCROW_FINAL_STATE', 'Transacoes em estado final nao podem ser modificadas.');
    }

    const statusPatch = this.getStatusTimestampPatch(input.toStatus);

    const updateResult = await tx.escrowTransaction.updateMany({
      where: {
        id: transaction.id,
        partnerId: input.partner.id,
        status: transaction.status,
        version: transaction.version,
      },
      data: {
        status: input.toStatus,
        version: { increment: 1 },
        ...statusPatch,
      },
    });

    if (updateResult.count !== 1) {
      throw new ConflictException('Escrow foi atualizado por outro processo. Tente novamente com seguranca.');
    }

    await this.ledgerPostingService.recordForStatusTransition(tx, {
      partnerId: input.partner.id,
      transactionId: transaction.id,
      fromStatus: transaction.status,
      toStatus: input.toStatus,
      amountMinor: transaction.amountMinor,
      currency: transaction.currency,
      feeMinor: this.ledgerPostingService.extractArkheFeeMinor(transaction.metadata, transaction.amountMinor),
    });

    await this.auditService.recordInTransaction(tx, {
      partnerId: input.partner.id,
      transactionId: transaction.id,
      action: AuditAction.STATUS_CHANGED,
      fromStatus: transaction.status,
      toStatus: input.toStatus,
      actorType: input.actorType,
      actorId: input.actorId,
      reason: input.reason,
      ipAddress: input.context.ipAddress,
      userAgent: input.context.userAgent,
      requestId: input.context.requestId,
      metadata: input.auditMetadata,
    });

    await tx.outboxEvent.create({
      data: {
        partnerId: input.partner.id,
        transactionId: transaction.id,
        aggregateType: 'ESCROW_TRANSACTION',
        aggregateId: transaction.id,
        eventType: OUTBOX_EVENT_ESCROW_STATUS_CHANGED,
        payload: {
          transactionId: transaction.id,
          fromStatus: transaction.status,
          toStatus: input.toStatus,
          actorType: input.actorType,
          actorId: input.actorId ?? null,
          reason: input.reason ?? null,
          amountMinor: transaction.amountMinor.toString(),
          currency: transaction.currency,
        } as Prisma.InputJsonValue,
        status: OutboxEventStatus.PENDING,
      },
    });

    return tx.escrowTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
  }

  private getStatusTimestampPatch(status: EscrowStatus): Prisma.EscrowTransactionUpdateManyMutationInput {
    const now = new Date();

    switch (status) {
      case EscrowStatus.FUNDS_SECURED:
        return { fundsSecuredAt: now };
      case EscrowStatus.DISPATCHED:
        return { dispatchedAt: now };
      case EscrowStatus.DELIVERED:
        return { deliveredAt: now };
      case EscrowStatus.COMPLETED:
        return { completedAt: now };
      case EscrowStatus.REFUNDED:
        return { refundedAt: now };
      default:
        return {};
    }
  }

  private async assertFinancialConfirmationMatchesEscrow(
    tx: Prisma.TransactionClient,
    input: {
      partnerId: string;
      transaction: {
        id: string;
        amountMinor: bigint;
        currency: string;
        metadata?: Prisma.JsonValue | null;
      };
      targetStatus: EscrowStatus;
    },
  ): Promise<void> {
    const expectedInstructionType = this.getInstructionTypeForFinalStatus(input.targetStatus);
    if (!expectedInstructionType) {
      return;
    }

    const succeededInstruction = await tx.paymentInstruction.findFirst({
      where: {
        partnerId: input.partnerId,
        transactionId: input.transaction.id,
        type: expectedInstructionType,
        status: PaymentInstructionStatus.SUCCEEDED,
        amountMinor: input.transaction.amountMinor,
        currency: input.transaction.currency,
      },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    });

    if (!succeededInstruction) {
      throw new DomainError(
        'ESCROW_FINANCIAL_CONFIRMATION_REQUIRED',
        `Nao e permitido mover o escrow para ${input.targetStatus} sem PaymentInstruction SUCCEEDED consistente.`,
        {
          transactionId: input.transaction.id,
          expectedInstructionType,
          targetStatus: input.targetStatus,
        },
      );
    }

    const expectedProviderCode = this.escrowProviderResolutionService.extractProviderCodeFromTransactionMetadata(
      input.transaction.metadata ?? null,
    );
    if (expectedProviderCode && succeededInstruction.providerCode !== expectedProviderCode) {
      throw new DomainError(
        'ESCROW_FINANCIAL_PROVIDER_MISMATCH',
        'PaymentInstruction confirmada nao corresponde ao providerCode esperado para o escrow.',
        {
          transactionId: input.transaction.id,
          targetStatus: input.targetStatus,
          expectedProviderCode,
          receivedProviderCode: succeededInstruction.providerCode,
        },
      );
    }
  }

  private getInstructionTypeForFinalStatus(status: EscrowStatus): PaymentInstructionType | null {
    switch (status) {
      case EscrowStatus.FUNDS_SECURED:
        return PaymentInstructionType.DEPOSIT;
      case EscrowStatus.COMPLETED:
        return PaymentInstructionType.RELEASE;
      case EscrowStatus.REFUNDED:
        return PaymentInstructionType.REFUND;
      default:
        return null;
    }
  }

  private getFailedStatusForInstruction(type: PaymentInstructionType): EscrowStatus | null {
    switch (type) {
      case PaymentInstructionType.DEPOSIT:
        return 'DEPOSIT_FAILED' as EscrowStatus;
      case PaymentInstructionType.RELEASE:
        return 'RELEASE_FAILED' as EscrowStatus;
      case PaymentInstructionType.REFUND:
        return 'REFUND_FAILED' as EscrowStatus;
      default:
        return null;
    }
  }

  private getPendingStatusForInstruction(type: PaymentInstructionType): EscrowStatus | null {
    switch (type) {
      case PaymentInstructionType.RELEASE:
        return EscrowStatus.RELEASE_PENDING;
      case PaymentInstructionType.REFUND:
        return EscrowStatus.REFUND_PENDING;
      default:
        return null;
    }
  }

  private async assertPhysicalOtpValid(
    tx: Prisma.TransactionClient,
    transaction: { id: string; metadata: Prisma.JsonValue | null },
    providedOtp?: string,
  ): Promise<void> {
    if (!providedOtp?.trim()) {
      throw new DomainError(
        'DELIVERY_OTP_REQUIRED',
        'OTP de entrega obrigatorio para concluir DELIVERED nesta estrategia.',
      );
    }

    const snapshot = readPhysicalOtpMetadata(transaction.metadata);
    if (!snapshot) {
      throw new DomainError('DELIVERY_OTP_NOT_CONFIGURED', 'OTP de entrega nao configurado para este escrow PHYSICAL_OTP.');
    }

    const metadata = snapshot.raw;
    const trimmedProvidedOtp = providedOtp.trim();
    const { expectedHash, expectedPlain, attemptCount, lockedAt, expiresAt } = snapshot;

    if (lockedAt) {
      throw new DomainError('DELIVERY_OTP_LOCKED', 'OTP de entrega bloqueado por excesso de tentativas.');
    }

    if (expiresAt) {
      const expiresAtMs = Date.parse(expiresAt);
      if (Number.isFinite(expiresAtMs) && Date.now() > expiresAtMs) {
        throw new DomainError('DELIVERY_OTP_EXPIRED', 'OTP de entrega expirado.');
      }
    }

    if (!expectedHash && !expectedPlain) {
      throw new DomainError(
        'DELIVERY_OTP_NOT_CONFIGURED',
        'OTP de entrega nao configurado para este escrow PHYSICAL_OTP.',
      );
    }

    let isValid = false;
    if (expectedHash) {
      const pepper = process.env.ESCROW_OTP_PEPPER ?? '';
      const computedHash = createHash('sha256').update(`${pepper}:${trimmedProvidedOtp}`).digest('hex');
      isValid = computedHash === expectedHash;
    } else {
      isValid = trimmedProvidedOtp === expectedPlain;
    }

    if (isValid) {
      const nextMetadata = {
        ...metadata,
        deliveryOtpAttemptCount: 0,
        deliveryOtpVerifiedAt: new Date().toISOString(),
      };
      await tx.escrowTransaction.update({
        where: { id: transaction.id },
        data: { metadata: nextMetadata as Prisma.InputJsonValue },
      });
      return;
    }

    const nextAttemptCount = attemptCount + 1;
    const nextMetadata: Record<string, unknown> = {
      ...metadata,
      deliveryOtpAttemptCount: nextAttemptCount,
      deliveryOtpLastAttemptAt: new Date().toISOString(),
    };

    if (nextAttemptCount >= 3) {
      nextMetadata.deliveryOtpLockedAt = new Date().toISOString();
    }

    await tx.escrowTransaction.update({
      where: { id: transaction.id },
      data: { metadata: nextMetadata as Prisma.InputJsonValue },
    });

    throw new DomainError('DELIVERY_OTP_INVALID', 'OTP de entrega invalido.');
  }
}
