import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { AuditActorType, EscrowStatus, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { withSerializableRetry } from '../../../../common/database/with-serializable-retry';
import { DomainError } from '../../../../common/errors/domain-error';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { EscrowProviderResolutionService } from '../services/escrow-provider-resolution.service';
import { EscrowTransitionService } from '../services/escrow-transition.service';
import { PaymentInstructionOrchestrator } from '../services/payment-instruction-orchestrator.service';
import { PrismaService } from '../../../../prisma/prisma.service';
import { canTransition } from '../../domain/state-machine/escrow-state-machine';
import { buildDomainLog } from '../../../../common/observability/observability-log.util';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class DisputeUseCase {
  private readonly logger = new Logger(DisputeUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentInstructionOrchestrator: PaymentInstructionOrchestrator,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
  ) {}

  async execute(input: {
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
    if (!input.idempotencyKey || input.idempotencyKey.trim().length < 8) {
      throw new BadRequestException('Cabecalho Idempotency-Key valido e obrigatorio para resolver disputa.');
    }

    const normalizedIdempotencyKey = input.idempotencyKey.trim();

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
              throw new DomainError('ESCROW_NOT_FOUND', 'Transacao de escrow nao encontrada para o parceiro informado.');
            }

            const partner = await tx.partner.findUnique({
              where: { id: input.partnerId },
              select: {
                id: true,
                code: true,
                name: true,
                status: true,
              },
            });

            if (!partner) {
              throw new DomainError('PARTNER_NOT_FOUND', 'Parceiro nao encontrado para resolucao de disputa.');
            }

            if (transaction.status !== EscrowStatus.DISPUTE) {
              throw new DomainError(
                'ESCROW_NOT_IN_DISPUTE',
                'Nao e permitido resolver disputa quando o escrow nao esta em DISPUTE.',
                { status: transaction.status },
              );
            }

            const instructionType =
              input.resolution === 'RELEASE' ? PaymentInstructionType.RELEASE : PaymentInstructionType.REFUND;

            const existingInstruction = await tx.paymentInstruction.findFirst({
              where: {
                partnerId: input.partnerId,
                idempotencyKey: normalizedIdempotencyKey,
              },
              orderBy: [{ createdAt: 'desc' }],
            });

            if (existingInstruction) {
              if (
                existingInstruction.partnerId !== input.partnerId ||
                existingInstruction.transactionId !== transaction.id ||
                existingInstruction.type !== instructionType
              ) {
                throw new ConflictException('Idempotency-Key ja foi usado para outra instrucao de pagamento.');
              }

              this.logger.log(
                buildDomainLog({
                  operation: 'resolveDispute',
                  action: 'resolver disputa',
                  entity: 'payment_instruction',
                  result: 'sucesso',
                  reason: `Idempotencia valida para resolucao ${input.resolution}.`,
                  partnerId: input.partnerId,
                  transactionId: transaction.id,
                  instructionId: existingInstruction.id,
                  providerCode: existingInstruction.providerCode,
                  message: 'Resolucao de disputa reutilizada por idempotencia.',
                }),
              );
              return existingInstruction;
            }

            const providerCode = await this.escrowProviderResolutionService.resolveReleaseProviderCodeInTransaction(tx, {
              partnerId: input.partnerId,
              transaction,
              requestedProviderCode: input.providerCode,
            });

            const nextStatus =
              instructionType === PaymentInstructionType.RELEASE ? EscrowStatus.RELEASE_PENDING : EscrowStatus.REFUND_PENDING;

            if (!canTransition(transaction.status, nextStatus)) {
              throw new DomainError(
                'ESCROW_DISPUTE_RESOLUTION_NOT_ALLOWED',
                'Estado atual do escrow nao permite a resolucao solicitada.',
                { status: transaction.status, resolution: input.resolution },
              );
            }

            const processingInstruction = await tx.paymentInstruction.findFirst({
              where: {
                partnerId: input.partnerId,
                transactionId: transaction.id,
                type: instructionType,
                status: { in: [PaymentInstructionStatus.PENDING, PaymentInstructionStatus.PROCESSING] },
              },
            });

            if (processingInstruction) {
              throw new ConflictException('Ja existe uma instrucao pendente para esta resolucao de disputa.');
            }

            const createdInstruction = await this.paymentInstructionOrchestrator.createInstructionInTransaction(tx, {
              partnerId: input.partnerId,
              transactionId: transaction.id,
              type: instructionType,
              amountMinor: transaction.amountMinor,
              currency: transaction.currency,
              providerCode,
              idempotencyKey: normalizedIdempotencyKey,
            });

            const partnerContext: CurrentPartner = {
              id: partner.id,
              code: partner.code,
              name: partner.name,
              status: partner.status,
              apiKeyScopes: [],
            };

            await this.escrowTransitionService.transitionStatusWithinTransaction(tx, {
              partner: partnerContext,
              transactionId: transaction.id,
              toStatus: nextStatus,
              actorType: AuditActorType.ADMIN,
              actorId: input.actorId,
              source: instructionType === PaymentInstructionType.RELEASE ? 'ADMIN_DISPUTE_RELEASE' : 'ADMIN_DISPUTE_REFUND',
              reason:
                input.reason ??
                (instructionType === PaymentInstructionType.RELEASE
                  ? 'Disputa resolvida: liberacao de pagamento autorizada.'
                  : 'Disputa resolvida: reembolso autorizado.'),
              auditMetadata: {
                disputeResolution: {
                  resolution: input.resolution,
                  decisionSummary: input.decisionSummary,
                  decisionEvidenceUrls: input.decisionEvidenceUrls ?? [],
                },
              } as Prisma.InputJsonValue,
              context: input.context,
            });

            this.logger.log(
              buildDomainLog({
                operation: 'resolveDispute',
                action: 'resolver disputa',
                entity: 'payment_instruction',
                result: 'sucesso',
                reason: `Disputa resolvida com instrucao ${input.resolution}.`,
                partnerId: input.partnerId,
                transactionId: transaction.id,
                instructionId: createdInstruction.id,
                providerCode,
                message: 'Resolucao de disputa iniciada.',
              }),
            );

            return createdInstruction;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      {
        onRetry: ({ attempt, delayMs }) => {
          this.logger.warn(
            buildDomainLog({
              operation: 'resolveDispute',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
              result: 'reexecucao',
              reason: `Tentativa ${attempt} com atraso de ${delayMs}ms.`,
              message: 'Retry de transacao serializavel executado.',
            }),
          );
        },
        onExhausted: ({ attempts, error }) => {
          this.logger.error(
            buildDomainLog({
              operation: 'resolveDispute',
              action: 'reexecutar transacao serializavel',
              entity: 'escrow',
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
}
