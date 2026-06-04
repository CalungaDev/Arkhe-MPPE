import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InboxEventStatus, PartnerStatus, PaymentInstructionStatus, Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { DomainError } from '../../../common/errors/domain-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { EscrowService } from '../../escrow/application/escrow.service';
import { ProviderWebhookEventDto } from '../interfaces/dto/provider-webhook-event.dto';
import { InboxRepository } from '../infrastructure/inbox.repository';
import { WebhookSecurityEventRepository } from '../infrastructure/webhook-security-event.repository';
import { SECRETS_PROVIDER_TOKEN } from '../../../common/secrets/secrets.constants';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly escrowService: EscrowService,
    private readonly inboxRepository: InboxRepository,
    private readonly webhookSecurityEventRepository: WebhookSecurityEventRepository,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {}

  async receiveProviderEvent(input: {
    provider: string;
    partnerId: string | undefined;
    providerEventId?: string;
    signature?: string;
    providerTimestamp?: string;
    rawBody?: Buffer;
    event: ProviderWebhookEventDto;
    context: RequestContext;
  }) {
    if (!input.partnerId) {
      throw new UnauthorizedException('Cabecalho x-partner-id e obrigatorio para webhooks de provedores.');
    }

    if (!isUUID(input.partnerId)) {
      throw new UnauthorizedException('Cabecalho x-partner-id invalido para webhooks de provedores.');
    }

    const normalizedProviderCode = this.normalizeProviderCode(input.provider);
    const providerEventId = input.providerEventId?.trim();
    const rawPayload = input.rawBody?.toString('utf8') ?? '';
    const fallbackPayloadForSecurity = rawPayload || JSON.stringify(input.event ?? {});

    if (!providerEventId) {
      await this.registerSecurityEvent({
        providerCode: normalizedProviderCode,
        sourceIp: input.context.ipAddress,
        reason: 'PROVIDER_EVENT_ID_AUSENTE',
        rawPayload: fallbackPayloadForSecurity,
      });
      throw new UnauthorizedException('Cabecalho x-provider-event-id e obrigatorio.');
    }

    if (input.event.providerEventId && input.event.providerEventId !== providerEventId) {
      await this.registerSecurityEvent({
        providerCode: normalizedProviderCode,
        sourceIp: input.context.ipAddress,
        reason: 'PROVIDER_EVENT_ID_MISMATCH',
        rawPayload: fallbackPayloadForSecurity,
      });
      throw new UnauthorizedException('Webhook rejeitado por inconsistência de provider event id.');
    }

    const validationResult = await this.validateWebhookSecurity({
      provider: normalizedProviderCode,
      signature: input.signature,
      providerTimestamp: input.providerTimestamp,
      rawBody: input.rawBody,
    });

    if (!validationResult.isValid) {
      await this.registerSecurityEvent({
        providerCode: normalizedProviderCode,
        sourceIp: input.context.ipAddress,
        reason: validationResult.reason,
        rawPayload: fallbackPayloadForSecurity,
      });
      throw new UnauthorizedException('Webhook rejeitado por falha de seguranca.');
    }

    if (this.normalizeProviderCode(input.event.providerCode) !== normalizedProviderCode) {
      await this.registerSecurityEvent({
        providerCode: normalizedProviderCode,
        sourceIp: input.context.ipAddress,
        reason: 'PROVIDER_CODE_MISMATCH',
        rawPayload: fallbackPayloadForSecurity,
      });
      throw new UnauthorizedException('Webhook rejeitado por divergencia de providerCode.');
    }

    if (input.event.partnerId !== input.partnerId) {
      await this.registerSecurityEvent({
        providerCode: normalizedProviderCode,
        sourceIp: input.context.ipAddress,
        reason: 'PARTNER_ID_MISMATCH',
        rawPayload: fallbackPayloadForSecurity,
      });
      throw new UnauthorizedException('Webhook rejeitado por divergencia de partnerId.');
    }

    await this.assertWebhookContractMatchesInstruction({
      providerCode: normalizedProviderCode,
      partnerId: input.partnerId,
      event: input.event,
      sourceIp: input.context.ipAddress,
      rawPayload: fallbackPayloadForSecurity,
    });

    const inboxEvent = await this.inboxRepository.createPending({
      partnerId: input.partnerId,
      transactionId: input.event.transactionId,
      provider: normalizedProviderCode,
      providerEventId,
      eventType: input.event.eventType,
      signature: input.signature,
      signatureValid: true,
      rawPayload,
      payload: input.event as unknown as Prisma.InputJsonValue,
      status: InboxEventStatus.PENDING,
    });

    if (!inboxEvent) {
      return {
        received: true,
        ignored: true,
        provider: normalizedProviderCode,
        providerEventId,
        message: 'Evento de webhook duplicado ignorado por idempotencia.',
      };
    }

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const partner = await tx.partner.findFirst({
            where: {
              id: input.partnerId,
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
            transactionId: input.event.transactionId,
            paymentInstructionId: input.event.paymentInstructionId,
            instructionType: input.event.instructionType,
            instructionStatus: input.event.instructionStatus,
            providerCode: input.event.providerCode,
            amountMinor: BigInt(input.event.amountMinor),
            currency: input.event.currency,
            providerReference: input.event.providerReference,
            reason: input.event.reason,
            context: input.context,
            actorId: normalizedProviderCode,
          });

          await tx.inboxEvent.update({
            where: { id: inboxEvent.id },
            data: {
              status: InboxEventStatus.PROCESSED,
              attempts: { increment: 1 },
              lastError: null,
              processedAt: new Date(),
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      const reason = this.resolveErrorMessage(error);
      await this.inboxRepository.markFailed(inboxEvent.id, reason);
      throw error;
    }

    return {
      received: true,
      provider: normalizedProviderCode,
      providerEventId,
      status: InboxEventStatus.PROCESSED,
      message: 'Webhook recebido e processado com sucesso.',
    };
  }

  async simulateSandboxPspWebhook(input: {
    partnerId: string;
    providerEventId?: string;
    event: Omit<ProviderWebhookEventDto, 'providerEventId'>;
    context: RequestContext;
  }) {
    const provider = 'sandbox_psp';
    const timestampSeconds = Math.floor(Date.now() / 1000);
    const providerTimestamp = String(timestampSeconds);
    const providerEventId = (input.providerEventId?.trim() || randomUUID()).slice(0, 160);

    const payload: ProviderWebhookEventDto = {
      providerEventId,
      ...input.event,
    };

    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const secret = await this.getProviderSecret(provider);
    const expected = createHmac('sha256', secret)
      .update(`${providerTimestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');
    const signature = `v1=${expected}`;

    return this.receiveProviderEvent({
      provider,
      partnerId: input.partnerId,
      providerEventId,
      signature,
      providerTimestamp,
      rawBody,
      event: payload,
      context: input.context,
    });
  }

  async simulateSandboxInstructionWebhook(input: {
    paymentInstructionId: string;
    instructionStatus: PaymentInstructionStatus;
    reason: string;
    providerEventId?: string;
    context: RequestContext;
  }) {
    const instruction = await this.prisma.paymentInstruction.findUnique({
      where: { id: input.paymentInstructionId },
      include: {
        transaction: true,
      },
    });

    if (!instruction) {
      throw new DomainError('PAYMENT_INSTRUCTION_NOT_FOUND', 'Instrucao de pagamento nao encontrada para sandbox.');
    }

    if (instruction.providerCode !== 'SANDBOX_PSP') {
      throw new DomainError(
        'SANDBOX_PROVIDER_REQUIRED',
        'Ferramenta sandbox so pode atuar sobre PaymentInstructions do provedor SANDBOX_PSP.',
        { providerCode: instruction.providerCode },
      );
    }

    const providerReference =
      instruction.providerReference ?? `sandbox_${instruction.type.toLowerCase()}_${instruction.transactionId}`;

    return this.simulateSandboxPspWebhook({
      partnerId: instruction.partnerId,
      providerEventId: input.providerEventId,
      event: {
        providerCode: 'SANDBOX_PSP',
        partnerId: instruction.partnerId,
        eventType: `payment.${instruction.type.toLowerCase()}.${input.instructionStatus.toLowerCase()}`,
        transactionId: instruction.transactionId,
        paymentInstructionId: instruction.id,
        instructionType: instruction.type,
        instructionStatus: input.instructionStatus,
        providerReference,
        amountMinor: instruction.amountMinor.toString(),
        currency: instruction.currency,
        occurredAt: new Date().toISOString(),
        reason: input.reason,
      },
      context: input.context,
    });
  }

  private async assertWebhookContractMatchesInstruction(input: {
    providerCode: string;
    partnerId: string;
    event: ProviderWebhookEventDto;
    sourceIp?: string;
    rawPayload: string;
  }): Promise<void> {
    const instruction = await this.prisma.paymentInstruction.findFirst({
      where: {
        id: input.event.paymentInstructionId,
        partnerId: input.partnerId,
        transactionId: input.event.transactionId,
      },
      include: {
        transaction: true,
      },
    });

    if (!instruction) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_NOT_FOUND',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: PaymentInstruction nao encontrada.');
    }

    if (instruction.providerCode !== input.event.providerCode.trim().toUpperCase()) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_PROVIDER_MISMATCH',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: providerCode divergente da instrucao.');
    }

    if (instruction.type !== input.event.instructionType) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_TYPE_MISMATCH',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: instructionType divergente.');
    }

    if (instruction.amountMinor !== BigInt(input.event.amountMinor)) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_AMOUNT_MISMATCH',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: amountMinor divergente.');
    }

    if (instruction.currency !== input.event.currency.trim().toUpperCase()) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_CURRENCY_MISMATCH',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: currency divergente.');
    }

    if (
      instruction.providerReference &&
      input.event.providerReference &&
      instruction.providerReference !== input.event.providerReference.trim()
    ) {
      await this.registerSecurityEvent({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: 'PAYMENT_INSTRUCTION_REFERENCE_MISMATCH',
        rawPayload: input.rawPayload,
      });
      throw new UnauthorizedException('Webhook rejeitado: providerReference divergente.');
    }
  }

  private async validateWebhookSecurity(input: {
    provider: string;
    signature?: string;
    providerTimestamp?: string;
    rawBody?: Buffer;
  }): Promise<{ isValid: true } | { isValid: false; reason: string }> {
    if (!input.rawBody) {
      return {
        isValid: false,
        reason: 'RAW_BODY_AUSENTE',
      };
    }

    const timestampValidation = this.validateProviderTimestamp(input.providerTimestamp);
    if (!timestampValidation.isValid) {
      return {
        isValid: false,
        reason: timestampValidation.reason,
      };
    }

    const signatureValid = await this.validateProviderSignature(
      input.provider,
      input.rawBody,
      input.signature,
      timestampValidation.timestampRaw,
    );

    if (!signatureValid) {
      return {
        isValid: false,
        reason: 'ASSINATURA_INVALIDA',
      };
    }

    return { isValid: true };
  }

  private async validateProviderSignature(
    provider: string,
    rawBody: Buffer,
    signature: string | undefined,
    timestampRaw: string,
  ): Promise<boolean> {
    if (!signature) {
      return false;
    }

    const normalizedSignature = signature.trim();
    if (!/^v1=[0-9a-fA-F]+$/.test(normalizedSignature)) {
      return false;
    }

    const secret = await this.getProviderSecret(provider);
    const receivedSignatureHex = normalizedSignature.replace(/^v1=/i, '').toLowerCase();
    const expected = createHmac('sha256', secret)
      .update(`${timestampRaw}.${rawBody.toString('utf8')}`)
      .digest('hex');

    const providedBuffer = Buffer.from(receivedSignatureHex, 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');

    if (providedBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return timingSafeEqual(providedBuffer, expectedBuffer);
  }

  private validateProviderTimestamp(
    rawProviderTimestamp: string | undefined,
  ): { isValid: true; timestampRaw: string; timestampSeconds: number } | { isValid: false; reason: string } {
    if (!rawProviderTimestamp) {
      return { isValid: false, reason: 'TIMESTAMP_AUSENTE' };
    }

    const timestampRaw = rawProviderTimestamp.trim();
    const parsed = Number(timestampRaw);
    if (!Number.isFinite(parsed)) {
      return { isValid: false, reason: 'TIMESTAMP_INVALIDO' };
    }

    const timestampSeconds = parsed > 1_000_000_000_000 ? Math.floor(parsed / 1000) : Math.floor(parsed);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const toleranceSeconds = this.getTimestampToleranceSeconds();

    if (timestampSeconds < nowSeconds - toleranceSeconds) {
      return { isValid: false, reason: 'TIMESTAMP_ANTIGO' };
    }

    if (timestampSeconds > nowSeconds + toleranceSeconds) {
      return { isValid: false, reason: 'TIMESTAMP_FUTURO' };
    }

    return { isValid: true, timestampRaw, timestampSeconds };
  }

  private getTimestampToleranceSeconds(): number {
    const configured = Number(this.configService.get<string>('WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS') ?? '300');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 300;
    }
    return Math.floor(configured);
  }

  private normalizeProviderCode(provider: string): string {
    return provider.trim().toLowerCase();
  }

  private async registerSecurityEvent(input: {
    providerCode: string;
    sourceIp?: string;
    reason: string;
    rawPayload: string;
  }): Promise<void> {
    try {
      await this.webhookSecurityEventRepository.create({
        providerCode: input.providerCode,
        sourceIp: input.sourceIp,
        reason: input.reason.slice(0, 160),
        rawPayloadHash: createHash('sha256').update(input.rawPayload).digest('hex'),
      });
    } catch (_error) {
      // Nao propaga falha de telemetria de seguranca para nao mascarar o erro principal.
    }
  }

  private async getProviderSecret(provider: string): Promise<string> {
    const providerKeyPrefix = `WEBHOOK_PROVIDER_${provider.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
    const secretNameKey = `${providerKeyPrefix}_SECRET_NAME`;
    const secretValueKey = `${providerKeyPrefix}_SECRET`;

    const secretName = this.configService.get<string>(secretNameKey);
    if (secretName) {
      return this.secretsProvider.getSecret(secretName);
    }

    const secret = this.configService.get<string>(secretValueKey);

    if (!secret) {
      throw new DomainError(
        'WEBHOOK_CONFIG_INVALIDA',
        `Segredo HMAC nao configurado para o provedor ${provider}. Defina ${secretNameKey} ou ${secretValueKey}.`,
      );
    }

    return secret;
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message.slice(0, 512);
    }
    return 'Falha inesperada ao processar evento da inbox.';
  }
}
