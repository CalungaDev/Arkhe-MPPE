import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { EscrowStatus, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { withSerializableRetry } from '../../../../common/database/with-serializable-retry';
import { DomainError } from '../../../../common/errors/domain-error';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { EscrowStrategy, resolveEscrowStrategyFromMetadata } from '../../domain/escrow-strategy';
import { canTransition } from '../../domain/state-machine/escrow-state-machine';
import { EscrowProviderResolutionService } from '../services/escrow-provider-resolution.service';
import { EscrowTransitionService, EscrowTransitionSource } from '../services/escrow-transition.service';
import { PaymentInstructionOrchestrator } from '../services/payment-instruction-orchestrator.service';
import { PrismaService } from '../../../../prisma/prisma.service';
import { buildDomainLog } from '../../../../common/observability/observability-log.util';

@Injectable()
export class ReleasePaymentUseCase {
  private readonly logger = new Logger(ReleasePaymentUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentInstructionOrchestrator: PaymentInstructionOrchestrator,
    private readonly escrowTransitionService: EscrowTransitionService,
    private readonly escrowProviderResolutionService: EscrowProviderResolutionService,
  ) {}

  async execute(input: {
    partner: CurrentPartner;
    transactionId: string;
    idempotencyKey: string | undefined;
    provider?: string;
    source?: Extract<
      EscrowTransitionSource,
      'PARTNER_REQUEST_RELEASE' | 'ADMIN_DISPUTE_RELEASE' | 'SYSTEM_AUTORELEASE'
    >;
  }) {
    if (!input.idempotencyKey || input.idempotencyKey.trim().length < 8) {
      throw new BadRequestException('Cabecalho Idempotency-Key valido e obrigatorio para libertar pagamento.');
    }

    const normalizedIdempotencyKey = input.idempotencyKey.trim();

    return withSerializableRetry(
      () =>
        this.prisma.$transaction(
          async (tx) => {
            const transaction = await tx.escrowTransaction.findFirst({
              where: {
                id: input.transactionId,
                partnerId: input.partner.id,
              },
            });

            if (!transaction) {
              throw new DomainError('ESCROW_NOT_FOUND', 'Transacao de escrow nao encontrada.');
            }

            const releaseStrategy = resolveEscrowStrategyFromMetadata(transaction.metadata);
            if (releaseStrategy === EscrowStrategy.SERVICES_MILESTONE) {
              throw new DomainError(
                'ESCROW_MILESTONE_REQUIRED',
                'Estrategia SERVICES_MILESTONE exige liberacao por marcos e nao permite RELEASE integral direto.',
              );
            }

            if (transaction.status === EscrowStatus.DISPUTE) {
              throw new DomainError(
                'ESCROW_IN_DISPUTE',
                'Escrow em disputa. Operacoes financeiras do parceiro estao congeladas ate resolucao.',
                { status: transaction.status },
              );
            }

            const existingInstruction = await tx.paymentInstruction.findFirst({
              where: {
                partnerId: input.partner.id,
                idempotencyKey: normalizedIdempotencyKey,
              },
              orderBy: [{ createdAt: 'desc' }],
            });

            if (existingInstruction) {
              if (
                existingInstruction.partnerId !== input.partner.id ||
                existingInstruction.transactionId !== transaction.id ||
                existingInstruction.type !== PaymentInstructionType.RELEASE
              ) {
                throw new ConflictException('Idempotency-Key ja foi usado para outra instrucao de pagamento.');
              }

              this.logger.log(
                buildDomainLog({
                  operation: 'releasePayment',
                  action: 'solicitar liberacao de pagamento',
                  entity: 'payment_instruction',
                  result: 'sucesso',
                  reason: 'Idempotencia valida. Instrucao reutilizada.',
                  partnerId: input.partner.id,
                  transactionId: transaction.id,
                  instructionId: existingInstruction.id,
                  providerCode: existingInstruction.providerCode,
                  message: 'Liberacao de pagamento reutilizada por idempotencia.',
                }),
              );
              return existingInstruction;
            }

            const providerCode = await this.escrowProviderResolutionService.resolveReleaseProviderCodeInTransaction(tx, {
              partnerId: input.partner.id,
              transaction,
              requestedProviderCode: input.provider,
            });

            if (!canTransition(transaction.status, EscrowStatus.RELEASE_PENDING)) {
              throw new DomainError(
                'ESCROW_RELEASE_NOT_ALLOWED',
                'Estado atual do escrow nao permite libertacao de pagamento.',
                { status: transaction.status },
              );
            }

            const processingRelease = await tx.paymentInstruction.findFirst({
              where: {
                partnerId: input.partner.id,
                transactionId: transaction.id,
                type: PaymentInstructionType.RELEASE,
                status: { in: [PaymentInstructionStatus.PENDING, PaymentInstructionStatus.PROCESSING] },
              },
            });

            if (processingRelease) {
              throw new ConflictException('Ja existe uma instrucao RELEASE pendente para este escrow.');
            }

            const createdInstruction = await this.paymentInstructionOrchestrator.createInstructionInTransaction(tx, {
              partnerId: input.partner.id,
              transactionId: transaction.id,
              type: PaymentInstructionType.RELEASE,
              amountMinor: transaction.amountMinor,
              currency: transaction.currency,
              providerCode,
              idempotencyKey: normalizedIdempotencyKey,
            });

            const releaseSource = input.source ?? 'PARTNER_REQUEST_RELEASE';
            const releaseActor = this.escrowTransitionService.resolveTransitionActorForSource(
              releaseSource,
              input.partner.id,
            );

            await this.escrowTransitionService.transitionStatusWithinTransaction(tx, {
              partner: input.partner,
              transactionId: transaction.id,
              toStatus: EscrowStatus.RELEASE_PENDING,
              actorType: releaseActor.actorType,
              actorId: releaseActor.actorId,
              source: releaseSource,
              reason: 'Liberacao de pagamento iniciada e aguardando confirmacao do provedor.',
              context: {},
            });

            this.logger.log(
              buildDomainLog({
                operation: 'releasePayment',
                action: 'solicitar liberacao de pagamento',
                entity: 'payment_instruction',
                result: 'sucesso',
                reason: 'Instrucao criada e escrow movido para RELEASE_PENDING.',
                partnerId: input.partner.id,
                transactionId: transaction.id,
                instructionId: createdInstruction.id,
                providerCode,
                message: 'Liberacao de pagamento iniciada.',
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
              operation: 'releasePayment',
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
              operation: 'releasePayment',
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
