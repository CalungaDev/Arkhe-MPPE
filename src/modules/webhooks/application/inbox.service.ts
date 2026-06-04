import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InboxEvent,
  PartnerStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
} from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { EscrowService } from '../../escrow/application/escrow.service';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { readInboxServiceConfig } from './operational.config';

@Injectable()
export class InboxService {
  private readonly logger = new Logger(InboxService.name);

  constructor(
    private readonly inboxRepository: InboxRepository,
    private readonly escrowService: EscrowService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async processFailedEvents(workerId: string): Promise<{ processedCount: number; deadLetterCount: number; backlog: number }> {
    const config = readInboxServiceConfig(this.configService);
    const claimedEvents = await this.inboxRepository.claimRetryBatch({
      workerId,
      limit: config.batchSize,
      leaseSeconds: config.leaseSeconds,
    });

    for (const event of claimedEvents) {
      this.logger.log(
        `Inbox retry claim adquirido. eventId=${event.id} providerCode=${event.provider} providerEventId=${event.providerEventId} attempts=${event.attempts} status=${event.status}`,
      );
    }

    const workerCount = Math.min(config.concurrency, Math.max(1, claimedEvents.length));
    let cursor = 0;

    const workerResults = await Promise.all(
      Array.from({ length: workerCount }).map(async () => {
        let localProcessedCount = 0;
        let localDeadLetterCount = 0;

        while (cursor < claimedEvents.length) {
          const index = cursor;
          cursor += 1;

          const event = claimedEvents[index];
          const result = await this.processClaimedEvent(event, workerId);
          localProcessedCount += 1;
          if (result.deadLettered) {
            localDeadLetterCount += 1;
          }
        }

        return {
          processedCount: localProcessedCount,
          deadLetterCount: localDeadLetterCount,
        };
      }),
    );

    const processedCount = workerResults.reduce((sum, entry) => sum + entry.processedCount, 0);
    const deadLetterCount = workerResults.reduce((sum, entry) => sum + entry.deadLetterCount, 0);
    const backlog = await this.inboxRepository.countBacklog();

    return {
      processedCount,
      deadLetterCount,
      backlog,
    };
  }

  listDeadLetter(input: { take?: number; partnerId?: string }) {
    return this.inboxRepository.listDeadLetter({
      take: Math.min(Math.max(input.take ?? 100, 1), 500),
      partnerId: input.partnerId,
    });
  }

  async retryDeadLetter(eventId: string): Promise<{ retried: boolean; eventId: string }> {
    const retried = await this.inboxRepository.retryDeadLetter({ eventId });
    if (!retried) {
      return {
        retried: false,
        eventId,
      };
    }

    this.logger.warn(`Inbox DEAD_LETTER enviado para retry manual. eventId=${eventId}`);
    return {
      retried: true,
      eventId,
    };
  }

  private async processClaimedEvent(
    event: InboxEvent,
    workerId: string,
  ): Promise<{ deadLettered: boolean }> {
    const payload = this.extractWebhookPayload(event.payload);
    if (!payload) {
      return {
        deadLettered: await this.markRetryFailure({
          event,
          workerId,
          reason: 'Payload do evento da inbox invalido para reprocessamento.',
        }),
      };
    }

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const partner = await tx.partner.findFirst({
            where: {
              id: event.partnerId,
              status: PartnerStatus.ACTIVE,
            },
            select: {
              id: true,
              code: true,
              name: true,
            },
          });

          if (!partner) {
            throw new DomainError('WEBHOOK_PARTNER_INVALIDO', 'Parceiro do webhook nao encontrado ou inativo.');
          }

          await this.escrowService.confirmPaymentInstructionFromWebhookWithinTransaction(tx, {
            partner: {
              id: partner.id,
              code: partner.code,
              name: partner.name,
              status: PartnerStatus.ACTIVE,
              apiKeyScopes: [],
            },
            transactionId: payload.transactionId,
            paymentInstructionId: payload.paymentInstructionId,
            instructionType: payload.instructionType,
            instructionStatus: payload.instructionStatus,
            providerCode: payload.providerCode,
            amountMinor: BigInt(payload.amountMinor),
            currency: payload.currency,
            providerReference: payload.providerReference,
            reason: payload.reason,
            context: {},
            actorId: event.provider,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      await this.inboxRepository.markProcessed({
        id: event.id,
        workerId,
      });

      this.logger.log(
        `Inbox retry processado com sucesso. eventId=${event.id} providerCode=${event.provider} providerEventId=${event.providerEventId} attempts=${event.attempts + 1} status=PROCESSED`,
      );
      return { deadLettered: false };
    } catch (error) {
      const reason = this.resolveErrorMessage(error);
      const deadLettered = await this.markRetryFailure({
        event,
        workerId,
        reason,
      });

      this.logger.warn(
        `Falha no retry da inbox. eventId=${event.id} providerCode=${event.provider} providerEventId=${event.providerEventId} attempts=${event.attempts + 1} status=${deadLettered ? 'DEAD_LETTER' : 'FAILED'} erro=${reason}`,
      );
      return { deadLettered };
    }
  }

  private async markRetryFailure(input: {
    event: InboxEvent;
    workerId: string;
    reason: string;
  }): Promise<boolean> {
    const result = await this.inboxRepository.markRetryFailure({
      id: input.event.id,
      workerId: input.workerId,
      errorMessage: input.reason,
      attempts: input.event.attempts,
      maxAttempts: input.event.maxAttempts,
      nextAttemptAt: this.calculateNextAttempt(input.event.attempts),
    });

    if (result.deadLettered) {
      this.logger.error(
        `Inbox event movido para DEAD_LETTER. eventId=${input.event.id} attempts=${input.event.attempts + 1}`,
      );
    }

    return result.deadLettered;
  }

  private extractWebhookPayload(payload: Prisma.JsonValue): {
    transactionId: string;
      paymentInstructionId: string;
      instructionType: PaymentInstructionType;
      instructionStatus: PaymentInstructionStatus;
      providerCode: string;
      amountMinor: string;
      currency: string;
      providerReference?: string;
      reason?: string;
    } | null {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }

    const raw = payload as Record<string, unknown>;
    const transactionId = typeof raw.transactionId === 'string' ? raw.transactionId : '';
    const paymentInstructionId = typeof raw.paymentInstructionId === 'string' ? raw.paymentInstructionId : '';
    const instructionType = raw.instructionType;
    const instructionStatus = raw.instructionStatus;
    const providerCode = typeof raw.providerCode === 'string' ? raw.providerCode : '';
    const amountMinor = typeof raw.amountMinor === 'string' ? raw.amountMinor : '';
    const currency = typeof raw.currency === 'string' ? raw.currency : '';

    if (!transactionId || !paymentInstructionId || !providerCode || !amountMinor || !currency) {
      return null;
    }

    if (
      instructionType !== PaymentInstructionType.DEPOSIT &&
      instructionType !== PaymentInstructionType.RELEASE &&
      instructionType !== PaymentInstructionType.REFUND
    ) {
      return null;
    }

    if (
      instructionStatus !== PaymentInstructionStatus.PROCESSING &&
      instructionStatus !== PaymentInstructionStatus.SUCCEEDED &&
      instructionStatus !== PaymentInstructionStatus.FAILED &&
      instructionStatus !== PaymentInstructionStatus.UNKNOWN
    ) {
      return null;
    }

    if (!/^[1-9][0-9]{0,17}$|^0$/.test(amountMinor)) {
      return null;
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      return null;
    }

    const providerReference = typeof raw.providerReference === 'string' ? raw.providerReference : undefined;
    const reason = typeof raw.reason === 'string' ? raw.reason : undefined;

    return {
      transactionId,
      paymentInstructionId,
      instructionType,
      instructionStatus,
      providerCode,
      amountMinor,
      currency,
      providerReference,
      reason,
    };
  }

  private calculateNextAttempt(attempts: number): Date {
    const config = readInboxServiceConfig(this.configService);
    const delaySeconds = Math.min(
      config.retryBaseSeconds * 2 ** attempts,
      config.retryMaxSeconds,
    );

    return new Date(Date.now() + delaySeconds * 1000);
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message.slice(0, 512);
    }

    return 'Falha inesperada ao reprocessar evento da inbox.';
  }
}
