import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentInstruction, PaymentInstructionStatus, PaymentInstructionType, Prisma } from '@prisma/client';
import { createHmac } from 'crypto';
import {
  OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED,
  OUTBOX_EVENT_PAYMENT_INSTRUCTION_DISPATCH,
  PaymentInstructionDispatchOutboxPayload,
} from '../../../common/constants/outbox-event-types';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  classifyProviderError,
  resolveProviderDispatchFailureCode,
} from '../../payments/domain/classify-provider-error';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';
import { buildDomainLog } from '../../../common/observability/observability-log.util';
import { OutboxEventWithPartner, OutboxRepository } from '../infrastructure/outbox.repository';
import { readOutboxServiceConfig } from './operational.config';

const WEBHOOK_TIMEOUT_MS = 8_000;
type ArkheWebhookEnvelope = {
  eventId: string;
  type: string;
  escrowId: string | null;
  status: string | null;
  timestamp: string;
  signature: string;
  data?: unknown;
};

@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    private readonly outboxRepository: OutboxRepository,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly paymentOrchestrator: PaymentOrchestratorService,
    private readonly partnerWebhookSecretCryptoService: PartnerWebhookSecretCryptoService,
  ) {}

  async processPendingEvents(workerId: string): Promise<{ processedCount: number; deadLetterCount: number; backlog: number }> {
    const config = readOutboxServiceConfig(this.configService);
    const pendingEvents = await this.outboxRepository.claimPendingBatch({
      workerId,
      limit: config.batchSize,
      leaseSeconds: config.leaseSeconds,
    });

    for (const event of pendingEvents) {
      this.logger.log(
        buildDomainLog({
          operation: 'processPendingEvents',
          action: 'reservar evento do outbox',
          entity: 'outbox_event',
          result: 'sucesso',
          reason: 'Evento reservado para processamento.',
          workerId,
          eventId: event.id,
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          message: 'Claim de outbox adquirido.',
        }),
      );
    }

    const byAggregate = new Map<string, OutboxEventWithPartner[]>();
    for (const event of pendingEvents) {
      const aggregateKey = event.aggregateId ?? event.id;
      const queue = byAggregate.get(aggregateKey) ?? [];
      queue.push(event);
      byAggregate.set(aggregateKey, queue);
    }

    const queues = Array.from(byAggregate.values());
    const workerCount = Math.min(config.concurrency, Math.max(1, queues.length));
    let cursor = 0;

    const workerResults = await Promise.all(
      Array.from({ length: workerCount }).map(async () => {
        let localProcessedCount = 0;
        let localDeadLetterCount = 0;

        while (cursor < queues.length) {
          const queueIndex = cursor;
          cursor += 1;
          const aggregateQueue = queues[queueIndex];

          for (const event of aggregateQueue) {
            const result = await this.dispatchEvent(event, workerId);
            localProcessedCount += 1;
            if (result.deadLettered) {
              localDeadLetterCount += 1;
            }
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
    const backlog = await this.outboxRepository.countBacklog();

    return {
      processedCount,
      deadLetterCount,
      backlog,
    };
  }

  listDeadLetter(input: { take?: number; partnerId?: string }) {
    return this.outboxRepository.listDeadLetter({
      take: Math.min(Math.max(input.take ?? 100, 1), 500),
      partnerId: input.partnerId,
    });
  }

  async retryDeadLetter(eventId: string): Promise<{ retried: boolean; eventId: string }> {
    const retried = await this.outboxRepository.retryDeadLetter({ eventId });
    if (!retried) {
      return {
        retried: false,
        eventId,
      };
    }

    this.logger.warn(
      buildDomainLog({
        operation: 'retryDeadLetter',
        action: 'reenviar evento do outbox',
        entity: 'outbox_event',
        result: 'sucesso',
        reason: 'Evento retirado de dead letter para nova tentativa.',
        eventId,
        message: 'Retry manual do dead letter executado.',
      }),
    );
    return {
      retried: true,
      eventId,
    };
  }

  private async dispatchEvent(
    event: OutboxEventWithPartner,
    workerId: string,
  ): Promise<{ deadLettered: boolean }> {
    if (
      event.eventType === OUTBOX_EVENT_PAYMENT_INSTRUCTION_DISPATCH ||
      event.eventType === OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED
    ) {
      return this.dispatchPaymentInstruction(event, workerId);
    }

    return this.dispatchPartnerWebhook(event, workerId);
  }

  private async dispatchPartnerWebhook(
    event: OutboxEventWithPartner,
    workerId: string,
  ): Promise<{ deadLettered: boolean }> {
    if (!event.partner.webhookUrl) {
      const deadLettered = await this.markOutboxFailure(event, workerId, 'Partner sem webhookUrl configurado.');
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPartnerWebhook',
          action: 'enviar webhook do parceiro',
          entity: 'outbox_event',
          result: 'falha',
          reason: 'Parceiro sem webhookUrl configurado.',
          partnerId: event.partner.id,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Falha no envio do webhook do parceiro.',
        }),
      );
      return { deadLettered };
    }

    if (!event.partner.webhookSecret) {
      const deadLettered = await this.markOutboxFailure(event, workerId, 'Partner sem webhookSecret configurado.');
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPartnerWebhook',
          action: 'enviar webhook do parceiro',
          entity: 'outbox_event',
          result: 'falha',
          reason: 'Parceiro sem webhookSecret configurado.',
          partnerId: event.partner.id,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Falha no envio do webhook do parceiro.',
        }),
      );
      return { deadLettered };
    }

    try {
      const timestamp = new Date().toISOString();
      const partnerWebhookSecret = await this.partnerWebhookSecretCryptoService.decrypt(event.partner.webhookSecret);
      const { envelope, signature } = this.buildSignedPartnerWebhookEnvelope({
        event,
        timestamp,
        partnerWebhookSecret,
      });

      const response = await fetch(event.partner.webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-outbox-event-id': event.id,
          'idempotency-key': event.id,
          'x-partner-id': event.partner.id,
          'x-event-type': event.eventType,
          'x-arkhe-timestamp': timestamp,
          'x-arkhe-signature': signature,
        },
        body: JSON.stringify(envelope),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`Webhook retornou status HTTP ${response.status}.`);
      }

      await this.outboxRepository.markSent({
        eventId: event.id,
        workerId,
      });
      this.logger.log(
        buildDomainLog({
          operation: 'dispatchPartnerWebhook',
          action: 'enviar webhook do parceiro',
          entity: 'outbox_event',
          result: 'sucesso',
          reason: 'Webhook entregue com sucesso.',
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Evento do outbox enviado.',
        }),
      );
      return { deadLettered: false };
    } catch (error) {
      const reason = this.resolveErrorMessage(error);
      const deadLettered = await this.markOutboxFailure(event, workerId, reason);
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPartnerWebhook',
          action: 'enviar webhook do parceiro',
          entity: 'outbox_event',
          result: deadLettered ? 'dead_letter' : 'falha',
          reason,
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Falha no envio do evento do outbox.',
        }),
      );
      return { deadLettered };
    }
  }

  private buildSignedPartnerWebhookEnvelope(input: {
    event: OutboxEventWithPartner;
    timestamp: string;
    partnerWebhookSecret: string;
  }): { envelope: ArkheWebhookEnvelope; signature: string } {
    const unsigned = this.buildPartnerWebhookUnsignedPayload({
      event: input.event,
      timestamp: input.timestamp,
    });

    const canonical = this.canonicalJson(unsigned);
    const signatureHex = createHmac('sha256', input.partnerWebhookSecret).update(canonical, 'utf8').digest('hex');
    const signature = `v1=${signatureHex}`;

    return {
      signature,
      envelope: {
        ...unsigned,
        signature,
      },
    };
  }

  private buildPartnerWebhookUnsignedPayload(input: {
    event: OutboxEventWithPartner;
    timestamp: string;
  }): Omit<ArkheWebhookEnvelope, 'signature'> {
    const { escrowId, status, data } = this.extractEscrowStatusChangedData(input.event.payload);

    return {
      eventId: input.event.id,
      type: input.event.eventType,
      escrowId: escrowId ?? input.event.aggregateId ?? null,
      status,
      timestamp: input.timestamp,
      ...(data !== undefined ? { data } : {}),
    };
  }

  private extractEscrowStatusChangedData(payload: Prisma.JsonValue): { escrowId: string | null; status: string | null; data?: unknown } {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { escrowId: null, status: null, data: payload };
    }

    const record = payload as Record<string, unknown>;
    const rawTransactionId = record.transactionId;
    const rawToStatus = record.toStatus;

    const escrowId = typeof rawTransactionId === 'string' && rawTransactionId.trim().length > 0 ? rawTransactionId : null;
    const status = typeof rawToStatus === 'string' && rawToStatus.trim().length > 0 ? rawToStatus : null;

    return {
      escrowId,
      status,
      data: payload,
    };
  }

  private canonicalJson(value: unknown): string {
    return JSON.stringify(this.sortJson(value));
  }

  private sortJson(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((entry) => this.sortJson(entry));
    }

    if (typeof value !== 'object') {
      return value;
    }

    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort((a, b) => a.localeCompare(b));
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      result[key] = this.sortJson(record[key]);
    }
    return result;
  }

  private async dispatchPaymentInstruction(
    event: OutboxEventWithPartner,
    workerId: string,
  ): Promise<{ deadLettered: boolean }> {
    const payload = this.extractInstructionDispatchPayload(event.payload);
    if (!payload) {
      const deadLettered = await this.markOutboxFailure(
        event,
        workerId,
        'Payload de outbox invalido para despachar instrucao de pagamento.',
      );
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPaymentInstruction',
          action: 'despachar instrucao de pagamento',
          entity: 'payment_instruction',
          result: 'falha',
          reason: 'Payload de dispatch invalido.',
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Falha no despacho da instrucao de pagamento.',
        }),
      );
      return { deadLettered };
    }

    const instruction = await this.prisma.paymentInstruction.findFirst({
      where: {
        id: payload.paymentInstructionId,
        partnerId: event.partner.id,
      },
    });

    if (!instruction) {
      const deadLettered = await this.markOutboxFailure(
        event,
        workerId,
        'Instrucao de pagamento nao encontrada para dispatch.',
      );
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPaymentInstruction',
          action: 'despachar instrucao de pagamento',
          entity: 'payment_instruction',
          result: 'falha',
          reason: 'Instrucao de pagamento nao encontrada.',
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          instructionId: payload.paymentInstructionId,
          eventId: event.id,
          workerId,
          message: 'Falha no despacho da instrucao de pagamento.',
        }),
      );
      return { deadLettered };
    }

    if (instruction.status !== PaymentInstructionStatus.PENDING) {
      await this.outboxRepository.markSent({
        eventId: event.id,
        workerId,
      });
      this.logger.log(
        buildDomainLog({
          operation: 'dispatchPaymentInstruction',
          action: 'despachar instrucao de pagamento',
          entity: 'payment_instruction',
          result: 'sucesso',
          reason: `Instrucao ja estava em ${instruction.status}.`,
          partnerId: event.partnerId,
          transactionId: instruction.transactionId,
          instructionId: instruction.id,
          providerCode: instruction.providerCode,
          eventId: event.id,
          workerId,
          message: 'Despacho ignorado porque a instrucao ja estava tratada.',
        }),
      );
      return { deadLettered: false };
    }

    try {
      const providerResult = await this.executePaymentInstructionDispatch(instruction);

      await this.prisma.$transaction(
        async (tx) => {
          await tx.paymentInstruction.update({
            where: { id: instruction.id },
            data: {
              providerReference: providerResult.providerReference,
              status: providerResult.success ? PaymentInstructionStatus.PROCESSING : PaymentInstructionStatus.FAILED,
              failureCode: providerResult.success ? null : 'PROVIDER_DISPATCH_FAILED',
              failureMessage: providerResult.success
                ? null
                : 'Falha no provedor ao iniciar instrucao de pagamento.',
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (providerResult.success) {
        await this.outboxRepository.markSent({
          eventId: event.id,
          workerId,
        });
        this.logger.log(
          buildDomainLog({
            operation: 'dispatchPaymentInstruction',
            action: 'despachar instrucao de pagamento',
            entity: 'payment_instruction',
            result: 'sucesso',
            reason: 'Instrucao despachada com sucesso ao provedor.',
            partnerId: event.partnerId,
            transactionId: instruction.transactionId,
            instructionId: instruction.id,
            providerCode: instruction.providerCode,
            eventId: event.id,
            workerId,
            message: 'Dispatch da instrucao concluido.',
          }),
        );
        return { deadLettered: false };
      }

      await this.outboxRepository.markSent({
        eventId: event.id,
        workerId,
      });
      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPaymentInstruction',
          action: 'despachar instrucao de pagamento',
          entity: 'payment_instruction',
          result: 'falha',
          reason: 'Provedor confirmou falha ao iniciar a instrucao.',
          partnerId: event.partnerId,
          transactionId: instruction.transactionId,
          instructionId: instruction.id,
          providerCode: instruction.providerCode,
          eventId: event.id,
          workerId,
          message: 'Instrucao marcada como falhada pelo provedor.',
        }),
      );
      return { deadLettered: false };
    } catch (error) {
      const reason = this.resolveProviderDispatchError(error);
      const classification = classifyProviderError(error);
      await this.prisma.$transaction(
        async (tx) => {
          await tx.paymentInstruction.update({
            where: { id: instruction.id },
            data: {
              status: classification,
              failureCode: resolveProviderDispatchFailureCode(error),
              failureMessage: reason,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      await this.outboxRepository.markSent({
        eventId: event.id,
        workerId,
      });

      this.logger.warn(
        buildDomainLog({
          operation: 'dispatchPaymentInstruction',
          action: 'despachar instrucao de pagamento',
          entity: 'payment_instruction',
          result: 'falha',
          reason,
          partnerId: event.partnerId,
          transactionId: instruction.transactionId,
          instructionId: instruction.id,
          providerCode: instruction.providerCode,
          eventId: event.id,
          workerId,
          message: 'Dispatch da instrucao ficou em estado ambiguo.',
        }),
      );
      return { deadLettered: false };
    }
  }

  private async executePaymentInstructionDispatch(instruction: PaymentInstruction): Promise<{
    success: boolean;
    providerReference: string;
  }> {
    if (
      instruction.type !== PaymentInstructionType.DEPOSIT &&
      instruction.type !== PaymentInstructionType.RELEASE &&
      instruction.type !== PaymentInstructionType.REFUND
    ) {
      throw new Error('Tipo de instrucao de pagamento nao suportado para dispatch.');
    }

    return this.paymentOrchestrator.dispatchInstruction({
      providerCode: instruction.providerCode,
      partnerId: instruction.partnerId,
      paymentInstructionId: instruction.id,
      transactionId: instruction.transactionId,
      instructionType: instruction.type,
      amountMinor: instruction.amountMinor,
      currency: instruction.currency,
      idempotencyKey: instruction.idempotencyKey,
      providerReference: instruction.providerReference ?? undefined,
    });
  }

  private extractInstructionDispatchPayload(payload: Prisma.JsonValue): PaymentInstructionDispatchOutboxPayload | null {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }

    const rawInstructionId = (payload as Record<string, unknown>).paymentInstructionId;
    if (typeof rawInstructionId !== 'string' || rawInstructionId.trim().length === 0) {
      return null;
    }

    return {
      paymentInstructionId: rawInstructionId,
    };
  }

  private resolveProviderDispatchError(error: unknown): string {
    if (error instanceof Error && error.message) {
      return `Erro ao comunicar com o provedor: ${error.message.slice(0, 450)}`;
    }
    return 'Erro inesperado ao comunicar com o provedor para iniciar instrucao de pagamento.';
  }

  private async markOutboxFailure(
    event: OutboxEventWithPartner,
    workerId: string,
    reason: string,
  ): Promise<boolean> {
    const failureResult = await this.outboxRepository.markFailure({
      eventId: event.id,
      workerId,
      errorMessage: reason.slice(0, 512),
      attempts: event.attempts,
      maxAttempts: event.maxAttempts,
      nextAttemptAt: this.calculateNextAttempt(event.attempts),
    });

    if (failureResult.deadLettered) {
      this.logger.error(
        buildDomainLog({
          operation: 'markOutboxFailure',
          action: 'processar falha do outbox',
          entity: 'outbox_event',
          result: 'dead_letter',
          reason: `Evento movido para dead letter apos ${event.attempts + 1} tentativa(s).`,
          partnerId: event.partnerId,
          transactionId: event.transactionId,
          eventId: event.id,
          workerId,
          message: 'Evento movido para dead letter.',
        }),
      );
    }

    return failureResult.deadLettered;
  }

  private calculateNextAttempt(attempts: number): Date {
    const config = readOutboxServiceConfig(this.configService);
    const retryBaseSeconds = config.retryBaseSeconds;
    const retryMaxSeconds = config.retryMaxSeconds;
    const delaySeconds = Math.min(
      retryBaseSeconds * 2 ** attempts,
      retryMaxSeconds,
    );

    return new Date(Date.now() + delaySeconds * 1000);
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message.slice(0, 512);
    }
    return 'Erro inesperado ao enviar webhook.';
  }
}
