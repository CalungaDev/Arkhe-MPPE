import { Body, Controller, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { WebhookThrottlerGuard } from './webhook-throttler.guard';
import { WebhookReceiver } from '../application/webhook-receiver.service';
import { ProviderWebhookEventDto } from './dto/provider-webhook-event.dto';

type RawBodyRequest = Request & { rawBody?: Buffer };

class HealthCheckResponse {
  @ApiProperty({ description: 'Resultado do health-check de integridade do pipeline de webhooks.' })
  status!: string;

  @ApiProperty({ description: 'Timestamp da verificacao.' })
  checkedAt!: string;

  @ApiProperty({ description: 'Provedor verificado.' })
  provider!: string;

  @ApiProperty({ description: 'Detalhes do verificacao.' })
  details?: string;
}

@ApiTags('Webhooks')
@UseGuards(WebhookThrottlerGuard)
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhookReceiver: WebhookReceiver) {}

  @Post('providers/:provider')
  @ApiOperation({ summary: 'Receive an inbound webhook from the financial executor with HMAC validation, inbox idempotency and transactional escrow processing.' })
  @ApiHeader({ name: 'x-provider-event-id', required: true })
  @ApiHeader({ name: 'x-provider-signature', required: true })
  @ApiHeader({ name: 'x-provider-timestamp', required: true })
  @ApiHeader({ name: 'x-partner-id', required: true })
  async receiveProviderWebhook(
    @Param('provider') provider: string,
    @Headers('x-partner-id') partnerId: string | undefined,
    @Headers('x-provider-event-id') providerEventId: string | undefined,
    @Headers('x-provider-signature') signature: string | undefined,
    @Headers('x-provider-timestamp') providerTimestamp: string | undefined,
    @Body() event: ProviderWebhookEventDto,
    @Req() request: RawBodyRequest,
  ) {
    // Le o corpo bruto diretamente do request (populado pelo middleware express.raw via NestJS rawBody:true),
    // em vez de depender de uma camada de servico HTTP para tal.
    const rawBody = request.rawBody ?? Buffer.from(JSON.stringify(event), 'utf8');

    return this.webhookReceiver.receiveProviderEvent({
      provider,
      partnerId,
      providerEventId,
      signature,
      providerTimestamp,
      rawBody,
      event,
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });
  }

  @Post('health-check')
  @ApiOperation({ summary: 'Health-check de integridade: envia um webhook de teste sintetico e verifica o pipeline completo.' })
  async healthCheck(): Promise<HealthCheckResponse> {
    const provider = 'health_check';
    const testPayload = {
      providerEventId: `health_${Date.now()}`,
      providerCode: provider.toUpperCase(),
      partnerId: '00000000-0000-0000-0000-000000000000',
      eventType: 'health.check.ping',
      transactionId: '00000000-0000-0000-0000-000000000000',
      paymentInstructionId: '00000000-0000-0000-0000-000000000000',
      instructionType: 'DEPOSIT' as const,
      instructionStatus: 'UNKNOWN' as const,
      providerReference: 'health-check',
      amountMinor: '0',
      currency: 'XXX',
      occurredAt: new Date().toISOString(),
      reason: 'Synthetic health-check webhook.',
    };

    try {
      // Tenta processar um evento sintetico para verificar que o pipeline esta integro.
      // Espera-se que falhe em validacao de contrato/instrucao, mas o importante e
      // que as validacoes de seguranca (timestamp, assinatura, rawBody) estejam operacionais.
      await this.webhookReceiver.receiveProviderEvent({
        provider,
        partnerId: testPayload.partnerId,
        providerEventId: testPayload.providerEventId,
        signature: 'v1=0000000000000000000000000000000000000000000000000000000000000000',
        providerTimestamp: String(Math.floor(Date.now() / 1000)),
        rawBody: Buffer.from(JSON.stringify(testPayload), 'utf8'),
        event: testPayload as ProviderWebhookEventDto,
        context: {},
      });

      return {
        status: 'unexpected_success',
        checkedAt: new Date().toISOString(),
        provider,
        details: 'O webhook sintetico foi processado inesperadamente com sucesso.',
      };
    } catch (error) {
      // O health-check espera que o webhook sintetico falhe em validacao,
      // o que confirma que o pipeline de seguranca esta operacional.
      const isExpectedSecurityFailure =
        error instanceof Error &&
        (error.message.includes('Webhook rejeitado') || error.message.includes('Cabecalho'));

      return {
        status: isExpectedSecurityFailure ? 'healthy' : 'degraded',
        checkedAt: new Date().toISOString(),
        provider,
        details: isExpectedSecurityFailure
          ? 'Pipeline de validacao de webhooks operacional. Falha esperada em evento sintetico.'
          : `Falha inesperada no pipeline: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      };
    }
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
