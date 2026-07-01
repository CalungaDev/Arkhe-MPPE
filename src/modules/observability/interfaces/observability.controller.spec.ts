import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ObservabilityController } from './observability.controller';
import { ObservabilityService } from '../application/observability.service';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';

describe('ObservabilityController', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ObservabilityController],
      providers: [
        InternalOperationsAuthGuard,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const values: Record<string, string> = {
                OPS_INTERNAL_API_KEY: 'internal-secret-key-1234567890',
                OPS_INTERNAL_IP_ALLOWLIST: '127.0.0.1',
                NODE_ENV: 'production',
              };

              return values[key];
            }),
          },
        },
        {
          provide: ObservabilityService,
          useValue: {
            getLiveness: jest.fn(() => ({
              status: 'ok',
              service: 'arkhe-core',
              timestamp: '2026-06-02T00:00:00.000Z',
            })),
            getReadiness: jest.fn(async () => ({
              ready: true,
              status: 'ready',
              checks: {
                safety: {
                  status: 'up',
                },
                database: {
                  status: 'up',
                  latencyMs: 3,
                },
                migrations: {
                  status: 'up',
                  pendingCount: 0,
                  failedCount: 0,
                },
                workers: {
                  status: 'up',
                  requiredHealthy: 8,
                  requiredTotal: 8,
                  details: [],
                },
                backlog: {
                  status: 'up',
                  outboxBacklog: 0,
                  outboxDeadLetter: 0,
                  inboxBacklog: 0,
                  inboxDeadLetter: 0,
                },
                auditExport: {
                  status: 'up',
                  lagSeconds: 0,
                  failures: 0,
                },
                reconciliation: {
                  status: 'up',
                  openMismatches: 0,
                  criticalOpenMismatches: 0,
                  ledgerUnbalancedTotal: 0,
                },
              },
              timestamp: '2026-06-02T00:00:00.000Z',
            })),
            buildPrometheusMetrics: jest.fn(async () =>
              [
                '# HELP arkhe_outbox_backlog_total Total de eventos em backlog no outbox.',
                '# TYPE arkhe_outbox_backlog_total gauge',
                'arkhe_outbox_backlog_total 0',
              ].join('\n') + '\n',
            ),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    await app.init();
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close();
  });

  it('deve manter health/live publico', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/ops/health/live`);
    expect(res.status).toBe(200);
  });

  it('deve bloquear readiness sem autenticacao interna', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/ops/health/ready`);
    expect(res.status).toBe(401);
  });

  it('deve bloquear metrics com chave interna invalida ou IP fora da allowlist', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/ops/metrics`, {
      headers: {
        'x-internal-api-key': 'internal-secret-key-1234567890',
        'x-forwarded-for': '10.0.0.10',
      },
    });

    expect(res.status).toBe(403);
  });

  it('deve permitir metrics com autenticacao interna e sanitizar o payload', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/ops/metrics`, {
      headers: {
        'x-internal-api-key': 'internal-secret-key-1234567890',
        'x-forwarded-for': '127.0.0.1',
      },
    });

    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(body).not.toContain('partnerId=');
    expect(body).not.toContain('transactionId=');
    expect(body).not.toContain('providerReference=');
    expect(body).not.toContain('apiKey=');
  });
});
