import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as express from 'express';
import { join } from 'node:path';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TraceContextService } from './common/observability/trace-context.service';
import { Logger } from '@nestjs/common';

import { GracefulShutdownService } from './common/graceful-shutdown/graceful-shutdown.service';

function isEnabled(value: string | undefined, defaultValue = false): boolean {
  if (value === undefined || value === null || value.trim() === '') {
    return defaultValue;
  }

  return ['true', '1', 'yes', 'y', 'on'].includes(value.trim().toLowerCase());
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });

  // Raw body capture MUST run before any other body parser.
  // The verify callback stores the raw Buffer in req.rawBody
  // before express.json() parses it into req.body.
  // This is critical for webhook HMAC signature verification.
  app.use(express.json({
    verify: (req: express.Request & { rawBody?: Buffer }, _res, buf: Buffer) => {
      req.rawBody = buf;
    },
  }));
  app.use(express.urlencoded({ extended: true }));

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
  const httpServer = app.getHttpAdapter().getInstance() as express.Express;
  app.use('/docs', express.static(join(rootDir, 'docs')));
  app.use('/demo/docs', express.static(join(rootDir, 'demo-app/docs')));
  app.use('/demo', express.static(join(rootDir, 'demo-app')));
  httpServer.get('/', (_req: Request, res: Response) => {
    res.redirect('/demo/interactive-demo.html');
 });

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
    const apiBasePath = '/api/v1';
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
      .setTitle('Arkhe Core API Reference')
      .setDescription(
        [
          'Arkhe Core is a non-custodial escrow orchestration API.',
          '',
          'It coordinates escrow state, payment instructions, provider webhooks, reconciliation, audit evidence, and partner isolation.',
          '',
          'Authorized financial executors perform regulated money movement.',
          '',
          'Scalar is the primary API reference. Swagger remains a fallback developer view.',
        ].join('\n'),
      )
      .setVersion('0.1.0')
      .addServer(apiBasePath, 'Arkhe Core API')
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
        'Orientation, onboarding and first validation steps.',
      )
      .addTag(
        TAG_PARTNERS,
        'Partner access, API keys, scopes and configuration.',
      )
      .addTag(
        TAG_ESCROWS,
        'Escrow lifecycle, state transitions and records.',
      )
      .addTag(
        TAG_PAYMENT_INSTRUCTIONS,
        'Payment instruction lifecycle and execution status.',
      )
      .addTag(
        TAG_FINANCIAL_EXECUTOR_SANDBOX,
        'Simulation tools for external executor flows.',
      )
      .addTag(
        TAG_WEBHOOKS,
        'Inbound provider events and outbound partner notifications.',
      )
      .addTag(
        TAG_LEDGER,
        'Technical ledger, audit trails and evidence.',
      )
      .addTag(
        TAG_RECONCILIATION,
        'Mismatch review and delayed confirmation handling.',
      )
      .addTag(
        TAG_OPERATIONS,
        'Operational dashboards, alerts and support tools.',
      )
      .addTag(
        TAG_OBSERVABILITY,
        'Health checks and metrics.',
      )
      .addTag(
        TAG_ADMIN,
        'Administrative actions for partners and disputes.',
      )
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup('api/v1/docs', app, swaggerDocument, {
      customSiteTitle: 'Arkhe Core API fallback',
      swaggerOptions: {
        docExpansion: 'none',
        displayRequestDuration: true,
        defaultModelsExpandDepth: -1,
        defaultModelExpandDepth: -1,
        filter: true,
        operationsSorter: 'alpha',
        tagsSorter: 'alpha',
        persistAuthorization: false,
      },
    });


  }

  const port = Number(process.env.PORT ?? 3000);

  await app.listen(port);

  // ── Graceful Shutdown ─────────────────────────────────────────────────
  // After listen() succeeds, wire up OS signals so we can drain workers,
  // release DB leases, and close connections cleanly before exit.

  const gracefulShutdownService = app.get(GracefulShutdownService);
  const shutdownLogger = new Logger('Bootstrap');
  const SHUTDOWN_TIMEOUT_MS = 30_000;
  const shutdownHttpServer = app.getHttpAdapter().getHttpServer();

  const handleShutdown = async (signal: string) => {
    shutdownLogger.log(`[Shutdown] Sinal ${signal} recebido. A iniciar fecho gracioso...`);

    // Prevent multiple shutdown sequences
    if (gracefulShutdownService.isShuttingDown) {
      shutdownLogger.warn(`[Shutdown] Sinal ${signal} ignorado — shutdown ja em curso.`);
      return;
    }

    // Forceful exit after timeout regardless of what is still running
    const forceExitTimer = setTimeout(() => {
      shutdownLogger.error('[Shutdown] Timeout de 30s excedido. A forcar encerramento.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      // Step 1: Stop accepting new HTTP requests
      shutdownLogger.log('[Shutdown] A fechar servidor HTTP para novas conexoes...');
      await new Promise<void>((resolve) => shutdownHttpServer.close(() => resolve()));
      shutdownLogger.log('[Shutdown] Servidor HTTP fechado.');

      // Step 2: Signal workers to stop and release leases
      shutdownLogger.log('[Shutdown] A aguardar paragem dos workers...');
      await gracefulShutdownService.shutdownAll(SHUTDOWN_TIMEOUT_MS);

      // Step 3: Close NestJS application context
      // This triggers OnModuleDestroy on PrismaService ($disconnect),
      // ScheduleModule (stops cron timers), and all other lifecycle-aware providers.
      shutdownLogger.log('[Shutdown] A fechar contexto da aplicacao NestJS...');
      await app.close();

      shutdownLogger.log('[Shutdown] Fecho concluido com sucesso.');
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido';
      shutdownLogger.error(`[Shutdown] Erro durante fecho gracioso: ${message}`);
      clearTimeout(forceExitTimer);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void handleShutdown('SIGTERM'));
  process.on('SIGINT', () => void handleShutdown('SIGINT'));
}

void bootstrap();
