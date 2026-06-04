import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  AuditAction,
  AuditActorType,
  EscrowStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from '@prisma/client';
import { createHash } from 'crypto';
import { OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED } from '../../../common/constants/outbox-event-types';
import { withSerializableRetry } from '../../../common/database/with-serializable-retry';
import { DomainError } from '../../../common/errors/domain-error';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { PaymentInstructionService } from '../../payment-instruction/application/payment-instruction.service';
import { EscrowProviderResolutionService } from './services/escrow-provider-resolution.service';
import { LedgerPostingService } from './services/ledger-posting.service';
import { EscrowTransitionService, EscrowTransitionSource } from './services/escrow-transition.service';
import { PaymentInstructionOrchestrator } from './services/payment-instruction-orchestrator.service';
import { DepositConfirmationUseCase } from './use-cases/deposit-confirmation.use-case';
import { DisputeUseCase } from './use-cases/dispute.use-case';
import { RefundPaymentUseCase } from './use-cases/refund-payment.use-case';
import { ReleasePaymentUseCase } from './use-cases/release-payment.use-case';
import { CreateEscrowDto } from '../interfaces/dto/create-escrow.dto';
import { EscrowStrategy, resolveEscrowStrategyFromMetadata } from '../domain/escrow-strategy';
import { buildDomainLog } from '../../../common/observability/observability-log.util';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class EscrowService {
  private readonly logger = new Logger(EscrowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly paymentInstructionService: PaymentInstructionService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
    private readonly ledgerPostingService: LedgerPostingService,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly paymentInstructionOrchestrator: PaymentInstructionOrchestrator,
    private readonly depositConfirmationUseCase: DepositConfirmationUseCase,
    private readonly releasePaymentUseCase: ReleasePaymentUseCase,
    private readonly refundPaymentUseCase: RefundPaymentUseCase,
    private readonly disputeUseCase: DisputeUseCase,
  ) {}

  async createEscrow(
    partnerContext: CurrentPartner,
    dto: CreateEscrowDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new BadRequestException('Cabecalho Idempotency-Key valido e obrigatorio.');
    }

    const normalizedIdempotencyKey = idempotencyKey.trim();
    const requestHash = this.hashCreateEscrowRequest(dto);

    try {
      return await withSerializableRetry(
        () =>
          this.prisma.$transaction(
            async (tx) => {
              const existing = await tx.escrowTransaction.findUnique({
                where: {
                  partner_idempotency_unique: {
                    partnerId: partnerContext.id,
                    idempotencyKey: normalizedIdempotencyKey,
                  },
                },
              });

              if (existing) {
                if (existing.requestHash !== requestHash) {
                  throw new ConflictException('Idempotency-Key ja foi utilizado com payload diferente.');
                }
                return existing;
              }

              const providerCode = await this.escrowProviderResolutionService.resolveProviderCodeForPartnerInTransaction(
                tx,
                partnerContext.id,
                dto.providerCode,
              );
              const transactionMetadata = this.escrowProviderResolutionService.mergeProviderCodeIntoMetadata(
                dto.metadata,
                providerCode,
                dto.escrowStrategy ?? EscrowStrategy.STANDARD,
              );

              const transaction = await tx.escrowTransaction.create({
                data: {
                  partnerId: partnerContext.id,
                  externalReference: dto.externalReference,
                  idempotencyKey: normalizedIdempotencyKey,
                  requestHash,
                  amountMinor: BigInt(dto.amountMinor),
                  currency: dto.currency,
                  status: EscrowStatus.PENDING_DEPOSIT,
                  buyerReference: dto.buyerReference,
                  sellerReference: dto.sellerReference,
                  description: dto.description,
                  expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
                  metadata: transactionMetadata as Prisma.InputJsonValue | undefined,
                },
              });

              const depositInstruction = await this.paymentInstructionService.createDepositInTransaction(tx, {
                partnerId: partnerContext.id,
                transactionId: transaction.id,
                amountMinor: transaction.amountMinor,
                currency: transaction.currency,
                providerCode,
                idempotencyKey: this.buildDepositInstructionIdempotencyKey(transaction.id),
              });

              const dispatchOutboxEvent = await tx.outboxEvent.create({
                data: {
                  partnerId: partnerContext.id,
                  transactionId: transaction.id,
                  aggregateType: 'PAYMENT_INSTRUCTION',
                  aggregateId: depositInstruction.id,
                  eventType: OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED,
                  payload: {
                    paymentInstructionId: depositInstruction.id,
                    escrowId: transaction.id,
                    amountMinor: transaction.amountMinor.toString(),
                    currency: transaction.currency,
                    providerCode: depositInstruction.providerCode,
                  } as Prisma.InputJsonValue,
                  status: 'PENDING',
                },
              });

              await this.auditService.recordInTransaction(tx, {
                partnerId: partnerContext.id,
                transactionId: transaction.id,
                action: AuditAction.ESCROW_CREATED,
                toStatus: EscrowStatus.PENDING_DEPOSIT,
                actorType: AuditActorType.PARTNER,
                actorId: partnerContext.id,
                ipAddress: context.ipAddress,
                userAgent: context.userAgent,
                requestId: context.requestId,
                metadata: {
                  externalReference: dto.externalReference ?? null,
                  idempotencyKey: normalizedIdempotencyKey,
                  depositInstructionId: depositInstruction.id,
                  dispatchOutboxEventId: dispatchOutboxEvent.id,
                },
              });

              return transaction;
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
          ),
        {
          onRetry: ({ attempt, delayMs }) => {
            this.logger.warn(
              buildDomainLog({
                operation: 'createEscrow',
                action: 'criar escrow',
                entity: 'escrow',
                result: 'reexecucao',
                reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
                partnerId: partnerContext.id,
                message: 'Retry de transacao serializavel executado.',
              }),
            );
          },
          onExhausted: ({ attempts, error }) => {
            this.logger.error(
              buildDomainLog({
                operation: 'createEscrow',
                action: 'criar escrow',
                entity: 'escrow',
                result: 'falha',
                reason: `Retries esgotados apos ${attempts} tentativa(s).`,
                partnerId: partnerContext.id,
                errorCode: error.code,
                message: 'Retries serializaveis esgotados.',
              }),
            );
          },
        },
      );
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        const existing = await this.prisma.escrowTransaction.findUnique({
          where: {
            partner_idempotency_unique: {
              partnerId: partnerContext.id,
              idempotencyKey: normalizedIdempotencyKey,
            },
          },
        });

        if (existing && existing.requestHash === requestHash) {
          return existing;
        }
      }

      throw error;
    }
  }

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
    return this.escrowTransitionService.transitionStatus(input);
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
    return this.escrowTransitionService.transitionStatusWithinTransaction(tx, input);
  }

  async releasePayment(input: {
    partner: CurrentPartner;
    transactionId: string;
    idempotencyKey: string | undefined;
    provider?: string;
    source?: Extract<
      EscrowTransitionSource,
      'PARTNER_REQUEST_RELEASE' | 'ADMIN_DISPUTE_RELEASE' | 'SYSTEM_AUTORELEASE'
    >;
  }) {
    return this.releasePaymentUseCase.execute(input);
  }

  async refundPayment(input: {
    partner: CurrentPartner;
    transactionId: string;
    idempotencyKey: string | undefined;
    provider?: string;
    source?: Extract<EscrowTransitionSource, 'PARTNER_REQUEST_REFUND' | 'ADMIN_DISPUTE_REFUND'>;
  }) {
    return this.refundPaymentUseCase.execute(input);
  }

  async resolveDispute(input: {
    partnerId: string;
    transactionId: string;
    resolution: 'RELEASE' | 'REFUND';
    idempotencyKey: string | undefined;
    providerCode?: string;
    reason?: string;
    decisionSummary: string;
    decisionEvidenceUrls?: string[];
    actorId: string;
    context: RequestContext;
  }) {
    return this.disputeUseCase.execute(input);
  }

  async resetDeliveryOtpLockByAdmin(input: {
    partnerId: string;
    transactionId: string;
    actorId: string;
    reason?: string;
    context: RequestContext;
  }) {
    return withSerializableRetry(
      () =>
        this.prisma.$transaction(
          async (tx) => {
            const transaction = await tx.escrowTransaction.findFirst({
              where: {
                id: input.transactionId,
                partnerId: input.partnerId,
              },
            });

            if (!transaction) {
              throw new DomainError('ESCROW_NOT_FOUND', 'Transacao de escrow nao encontrada.');
            }

            const strategy = resolveEscrowStrategyFromMetadata(transaction.metadata);
            if (strategy !== EscrowStrategy.PHYSICAL_OTP) {
              throw new DomainError(
                'DELIVERY_OTP_RESET_NOT_ALLOWED',
                'Reset de OTP permitido apenas para escrows com estrategia PHYSICAL_OTP.',
              );
            }

            if (!transaction.metadata || typeof transaction.metadata !== 'object' || Array.isArray(transaction.metadata)) {
              throw new DomainError(
                'DELIVERY_OTP_NOT_CONFIGURED',
                'OTP de entrega nao configurado para este escrow PHYSICAL_OTP.',
              );
            }

            const currentMetadata = transaction.metadata as Record<string, unknown>;
            const lockedAt =
              typeof currentMetadata.deliveryOtpLockedAt === 'string' ? currentMetadata.deliveryOtpLockedAt : null;
            const attemptCountRaw = Number(currentMetadata.deliveryOtpAttemptCount ?? 0);
            const attemptCount = Number.isFinite(attemptCountRaw) && attemptCountRaw > 0 ? Math.floor(attemptCountRaw) : 0;

            if (!lockedAt && attemptCount === 0) {
              throw new DomainError('DELIVERY_OTP_NOT_LOCKED', 'Nao existe bloqueio de OTP ativo para reset neste escrow.');
            }

            const nextMetadata: Record<string, unknown> = {
              ...currentMetadata,
              deliveryOtpAttemptCount: 0,
              deliveryOtpLockResetAt: new Date().toISOString(),
              deliveryOtpLockResetBy: input.actorId,
            };
            delete nextMetadata.deliveryOtpLockedAt;

            const updatedTransaction = await tx.escrowTransaction.update({
              where: { id: transaction.id },
              data: {
                metadata: nextMetadata as Prisma.InputJsonValue,
              },
            });

            await this.auditService.recordInTransaction(tx, {
              partnerId: input.partnerId,
              transactionId: transaction.id,
              action: AuditAction.STATUS_CHANGED,
              fromStatus: transaction.status,
              toStatus: transaction.status,
              actorType: AuditActorType.ADMIN,
              actorId: input.actorId,
              reason: input.reason ?? 'Reset administrativo de bloqueio de OTP de entrega.',
              ipAddress: input.context.ipAddress,
              userAgent: input.context.userAgent,
              requestId: input.context.requestId,
              metadata: {
                operation: 'DELIVERY_OTP_LOCK_RESET',
                previousDeliveryOtpLockedAt: lockedAt,
                previousDeliveryOtpAttemptCount: attemptCount,
              },
            });

            this.logger.warn(
              buildDomainLog({
                operation: 'resetDeliveryOtpLockByAdmin',
                action: 'resetar bloqueio de OTP',
                entity: 'escrow',
                result: 'sucesso',
                reason: 'Bloqueio de OTP de entrega resetado com sucesso.',
                partnerId: input.partnerId,
                transactionId: transaction.id,
                message: 'Reset administrativo de OTP executado.',
              }),
            );

            return updatedTransaction;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      {
        onRetry: ({ attempt, delayMs }) => {
          this.logger.warn(
            buildDomainLog({
              operation: 'resetDeliveryOtpLockByAdmin',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
              result: 'reexecucao',
              reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
              partnerId: input.partnerId,
              transactionId: input.transactionId,
              message: 'Retry de transacao serializavel executado.',
            }),
          );
        },
        onExhausted: ({ attempts, error }) => {
          this.logger.error(
            buildDomainLog({
              operation: 'resetDeliveryOtpLockByAdmin',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
              result: 'falha',
              reason: `Retries esgotados apos ${attempts} tentativa(s).`,
              partnerId: input.partnerId,
              transactionId: input.transactionId,
              errorCode: error.code,
              message: 'Retries serializaveis esgotados.',
            }),
          );
        },
      },
    );
  }

  async confirmPaymentInstructionFromWebhook(input: {
    partner: CurrentPartner;
    transactionId: string;
    paymentInstructionId: string;
    instructionType: PaymentInstructionType;
    instructionStatus: PaymentInstructionStatus;
    providerCode: string;
    amountMinor?: bigint;
    currency?: string;
    providerReference?: string;
    reason?: string;
    context: RequestContext;
    actorId: string;
  }) {
    return this.paymentInstructionOrchestrator.applyPaymentInstructionResult({
      partner: input.partner,
      transactionId: input.transactionId,
      paymentInstructionId: input.paymentInstructionId,
      instructionType: input.instructionType,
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

  async confirmPaymentInstructionFromWebhookWithinTransaction(
    tx: Prisma.TransactionClient,
    input: {
      partner: CurrentPartner;
      transactionId: string;
      paymentInstructionId: string;
      instructionType: PaymentInstructionType;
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
      instructionType: input.instructionType,
      providerCode: input.providerCode,
      amountMinor: input.amountMinor,
      currency: input.currency,
      providerReference: input.providerReference,
      reason: input.reason,
      context: input.context,
      actorId: input.actorId,
      providerStatus: input.instructionStatus,
      actorType: AuditActorType.WEBHOOK,
      source: 'PSP_WEBHOOK',
    });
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
    return this.paymentInstructionOrchestrator.applyPaymentInstructionResult(input);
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
    return this.paymentInstructionOrchestrator.applyPaymentInstructionResultWithinTransaction(tx, input);
  }

  private hashCreateEscrowRequest(dto: CreateEscrowDto): string {
    const canonicalPayload = JSON.stringify({
      externalReference: dto.externalReference ?? null,
      amountMinor: dto.amountMinor,
      currency: dto.currency,
      buyerReference: dto.buyerReference,
      sellerReference: dto.sellerReference,
      description: dto.description ?? null,
      expiresAt: dto.expiresAt ?? null,
      metadata: dto.metadata ?? null,
      escrowStrategy: dto.escrowStrategy ?? null,
    });

    return createHash('sha256').update(canonicalPayload).digest('hex');
  }

  private buildDepositInstructionIdempotencyKey(transactionId: string): string {
    return `deposit:${transactionId}`;
  }

  private extractArkheFeeMinor(metadata: Prisma.JsonValue | null, amountMinor: bigint): bigint {
    return this.ledgerPostingService.extractArkheFeeMinor(metadata, amountMinor);
  }

  private isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
