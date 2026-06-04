import { Body, Controller, Get, Headers, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { DemoWebhookSinkService } from '../application/demo-webhook-sink.service';

type RawBodyRequest = Request & { rawBody?: Buffer };

@ApiTags('Webhooks')
@Controller('demo/webhooks/arkhe')
export class DemoWebhookSinkController {
  constructor(private readonly demoWebhookSinkService: DemoWebhookSinkService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os webhooks de demo recebidos localmente.' })
  list() {
    return this.demoWebhookSinkService.list();
  }

  @Post()
  @ApiOperation({ summary: 'Recebe webhooks de demo emitidos pelo sink local.' })
  receive(
    @Body() body: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() request: RawBodyRequest,
  ) {
    if ((process.env.NODE_ENV ?? 'development').trim().toLowerCase() === 'production') {
      throw new ServiceUnavailableException('Sink de demo indisponivel em producao.');
    }

    const normalizedHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      normalizedHeaders[key] = Array.isArray(value) ? value[0] ?? '' : value ?? '';
    }

    return this.demoWebhookSinkService.record({
      method: request.method,
      path: request.originalUrl,
      headers: normalizedHeaders,
      body,
    });
  }
}
