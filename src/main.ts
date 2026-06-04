import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import * as express from 'express';
import { join } from 'node:path';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TraceContextService } from './common/observability/trace-context.service';

function isEnabled(value: string | undefined, defaultValue = false): boolean {
  if (value === undefined || value === null || value.trim() === '') {
    return defaultValue;
  }

  return ['true', '1', 'yes', 'y', 'on'].includes(value.trim().toLowerCase());
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  if (process.env.TRUST_PROXY === 'true') {
    const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? '1');

    app
      .getHttpAdapter()
      .getInstance()
      .set('trust proxy', Number.isInteger(trustProxyHops) ? trustProxyHops : 1);
  }

  const corsOrigin = (process.env.CORS_ORIGIN ?? '').trim();

  if (corsOrigin) {
    const origin =
      corsOrigin === '*'
        ? true
        : corsOrigin
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean);

    app.enableCors({
      origin,
      credentials: true,
      exposedHeaders: ['Idempotency-Key'],
    });
  }

  const rootDir = process.cwd();
  app.use('/docs', express.static(join(rootDir, 'docs')));
  app.use('/playground', express.static(join(rootDir, 'playground')));
  app.use('/pwa', express.static(join(rootDir, 'pwa')));

  app.setGlobalPrefix('api/v1');

  const traceContextService = app.get(TraceContextService);
  app.use(traceContextService.middleware());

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

  app.useGlobalFilters(app.get(AllExceptionsFilter));
  app.useGlobalInterceptors(app.get(LoggingInterceptor));

  const enableApiDocs = isEnabled(process.env.ENABLE_API_DOCS, false);

  if (enableApiDocs) {
    const TAG_GETTING_STARTED = 'Getting Started';
    const TAG_PARTNERS = 'Partners';
    const TAG_ESCROWS = 'Escrows';
    const TAG_PAYMENT_INSTRUCTIONS = 'Payment Instructions';
    const TAG_FINANCIAL_EXECUTOR_SANDBOX = 'Financial Executor Sandbox';
    const TAG_WEBHOOKS = 'Webhooks';
    const TAG_LEDGER = 'Ledger';
    const TAG_RECONCILIATION = 'Reconciliation';
    const TAG_OPERATIONS = 'Operations';
    const TAG_OBSERVABILITY = 'Observability';
    const TAG_ADMIN = 'Admin';

    const swaggerConfig = new DocumentBuilder()
      .setTitle('Arkhe Core API')
      .setDescription(
        [
          'Non-custodial escrow orchestration API for PSPs, banks, marketplaces, fintechs and B2B platforms.',
          '',
          'Arkhe does not receive, custody or move funds. It orchestrates transaction state, release and refund rules, emits PaymentInstructions, records events, maintains a technical ledger, keeps audit trails, supports idempotency and enables reconciliation.',
          '',
          'An authorized financial executor, such as a licensed PSP, bank, licensed wallet or equivalent regulated infrastructure, always performs and confirms the financial movement.',
          '',
          'This API documentation is organized in two layers: a partner guide for strategy and integration, and a technical reference for endpoints, payloads and responses.',
          '',
          'Sandbox flows are simulated and must not be treated as real money movement.',
        ].join('\n'),
      )
      .setVersion('0.1.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Token',
        },
        'admin-bearer',
      )
      .addApiKey(
        {
          type: 'apiKey',
          name: 'x-partner-id',
          in: 'header',
        },
        'x-partner-id',
      )
      .addApiKey(
        {
          type: 'apiKey',
          name: 'x-api-key',
          in: 'header',
        },
        'x-api-key',
      )
      .addTag(
        TAG_GETTING_STARTED,
        'Quickstart, partner onboarding and first validation steps.',
      )
      .addTag(
        TAG_PARTNERS,
        'Partner onboarding, API keys, scopes and partner configuration.',
      )
      .addTag(
        TAG_ESCROWS,
        'Escrow lifecycle, state transitions, instructions and ledger views.',
      )
      .addTag(
        TAG_PAYMENT_INSTRUCTIONS,
        'PaymentInstruction lifecycle and technical execution status.',
      )
      .addTag(
        TAG_FINANCIAL_EXECUTOR_SANDBOX,
        'Sandbox tools that simulate an external financial executor.',
      )
      .addTag(
        TAG_WEBHOOKS,
        'Inbound and outbound webhooks, signature validation and inbox/outbox processing.',
      )
      .addTag(
        TAG_LEDGER,
        'Technical ledger, audit trails and exportable evidence.',
      )
      .addTag(
        TAG_RECONCILIATION,
        'Reconciliation runs, mismatch review and delayed confirmation handling.',
      )
      .addTag(
        TAG_OPERATIONS,
        'Operational dashboards, alerts and internal support tools.',
      )
      .addTag(
        TAG_OBSERVABILITY,
        'Health checks and Prometheus metrics.',
      )
      .addTag(
        TAG_ADMIN,
        'Administrative actions for partners, disputes and operational control.',
      )
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup('api/v1/docs', app, swaggerDocument, {
      swaggerOptions: {
        persistAuthorization: false,
      },
    });

    app.use(
      '/api/v1/reference',
      apiReference({
        content: swaggerDocument,
        layout: 'modern',
      }),
    );
  }

  const port = Number(process.env.PORT ?? 3000);

  await app.listen(port);
}

void bootstrap();
