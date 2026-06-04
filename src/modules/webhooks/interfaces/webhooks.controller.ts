import { Body, Controller, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PartnerPreAuthThrottlerGuard } from '../../auth/guards/partner-preauth-throttler.guard';
import { WebhooksService } from '../application/webhooks.service';
import { ProviderWebhookEventDto } from './dto/provider-webhook-event.dto';

type RawBodyRequest = Request & { rawBody?: Buffer };

@ApiTags('Webhooks')
@UseGuards(PartnerPreAuthThrottlerGuard)
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('providers/:provider')
  @ApiOperation({ summary: 'Receive an inbound webhook from the financial executor with HMAC validation, inbox idempotency and transactional escrow processing.' })
  @ApiHeader({ name: 'x-provider-event-id', required: true })
  @ApiHeader({ name: 'x-provider-signature', required: true })
  @ApiHeader({ name: 'x-provider-timestamp', required: true })
  @ApiHeader({ name: 'x-partner-id', required: true })
  receiveProviderWebhook(
    @Param('provider') provider: string,
    @Headers('x-partner-id') partnerId: string | undefined,
    @Headers('x-provider-event-id') providerEventId: string | undefined,
    @Headers('x-provider-signature') signature: string | undefined,
    @Headers('x-provider-timestamp') providerTimestamp: string | undefined,
    @Body() event: ProviderWebhookEventDto,
    @Req() request: RawBodyRequest,
  ) {
    return this.webhooksService.receiveProviderEvent({
      provider,
      partnerId,
      providerEventId,
      signature,
      providerTimestamp,
      rawBody: request.rawBody,
      event,
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
