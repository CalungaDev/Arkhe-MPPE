import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { PartnerPreAuthThrottlerGuard } from '../../auth/guards/partner-preauth-throttler.guard';
import { WebhooksService } from '../application/webhooks.service';
import { WebhooksController } from './webhooks.controller';

class AllowWebhookPreAuthGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('WebhooksController', () => {
  let app: INestApplication;
  const webhooksService = {
    receiveProviderEvent: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [WebhooksController],
      providers: [
        {
          provide: WebhooksService,
          useValue: webhooksService,
        },
      ],
    }).overrideGuard(PartnerPreAuthThrottlerGuard)
      .useValue(new AllowWebhookPreAuthGuard());

    const moduleRef = await testingModule.compile();

    app = moduleRef.createNestApplication({
      rawBody: true,
    });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: {
          enableImplicitConversion: false,
        },
      }),
    );
    await app.init();
    await app.listen(0);
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('deve receber webhook valido e encaminhar headers, body e contexto', async () => {
    webhooksService.receiveProviderEvent.mockResolvedValue({
      received: true,
      status: 'PROCESSED',
    });

    const payload = {
      providerEventId: 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
      providerCode: 'SANDBOX_PSP',
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      eventType: 'payment.release.succeeded',
      transactionId: '5261c1db-14cc-46cd-b13c-48f4c261dc63',
      paymentInstructionId: 'fc97f803-a5f1-437c-a48b-1da4b97d7ce1',
      instructionType: PaymentInstructionType.RELEASE,
      instructionStatus: PaymentInstructionStatus.SUCCEEDED,
      providerReference: 'sandbox_release_9823479823',
      amountMinor: '25000000',
      currency: 'AOA',
      occurredAt: '2026-06-02T12:30:45.000Z',
      reason: 'Confirmacao de release recebida.',
    };

    const res = await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': '8d10b927-5aed-4695-8c98-db76efe17f9c',
        'x-provider-event-id': 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717331445',
        'user-agent': 'jest-test',
        'x-request-id': 'req-webhook-1',
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body).toEqual({
      received: true,
      status: 'PROCESSED',
    });

    expect(webhooksService.receiveProviderEvent).toHaveBeenCalledTimes(1);
    const call = webhooksService.receiveProviderEvent.mock.calls[0][0];
    expect(call).toEqual(
      expect.objectContaining({
        provider: 'sandbox_psp',
        partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
        providerEventId: 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
        signature: 'v1=abcdef0123456789',
        providerTimestamp: '1717331445',
        event: payload,
        context: expect.objectContaining({
          userAgent: 'jest-test',
          requestId: 'req-webhook-1',
        }),
      }),
    );
    expect(Buffer.isBuffer(call.rawBody)).toBe(true);
    expect(call.rawBody.toString('utf8')).toBe(JSON.stringify(payload));
  });

  it('deve rejeitar webhook com body invalido antes de chamar o service', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/webhooks/providers/sandbox_psp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-partner-id': '8d10b927-5aed-4695-8c98-db76efe17f9c',
        'x-provider-event-id': 'evt_01JAK6FNG76C1M9E38Y0A7B9M8',
        'x-provider-signature': 'v1=abcdef0123456789',
        'x-provider-timestamp': '1717331445',
      },
      body: JSON.stringify({
        providerCode: 'sandbox_psp',
        partnerId: 'invalid-uuid',
      }),
    });

    expect(res.status).toBe(400);
    expect(webhooksService.receiveProviderEvent).not.toHaveBeenCalled();
  });
});
