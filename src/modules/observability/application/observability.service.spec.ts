import { ObservabilityService } from './observability.service';

describe('ObservabilityService', () => {
  function buildService(options?: { safetyFailure?: Error }) {
    const prisma = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ pending_count: 0, failed_count: 0 }]),
      inboxEvent: {
        count: jest.fn(async () => 0),
      },
      reconciliationItem: {
        count: jest.fn(async () => 0),
      },
      auditExportBatch: {
        findFirst: jest.fn(async () => null),
      },
      auditLog: {
        findFirst: jest.fn(async () => null),
      },
    };

    const operationsMonitoringService = {
      getDashboard: jest.fn(async () => ({
        outbox: { backlog: 0, deadLetter: 0 },
        paymentInstructions: { unknown: 0 },
        reconciliation: { criticalOpenMismatches: 0 },
        auth: { recentFailures: 0 },
        physicalOtp: { lockedCount: 0 },
      })),
    };

    const productionSafetyService = {
      assertProductionSafety: jest.fn(async () => {
        if (options?.safetyFailure) {
          throw options.safetyFailure;
        }
      }),
    };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'AUDIT_EXPORT_AUTO_ENABLED') {
          return 'true';
        }

        return undefined;
      }),
    };

    const workerHeartbeatService = {
      getState: jest.fn(() => ({
        lastHeartbeatAtMs: Date.now(),
        lastSuccessAtMs: Date.now(),
        lastFailureAtMs: null,
        lastErrorCode: null,
        failureCount: 0,
        successCount: 1,
      })),
      getBootAtMs: jest.fn(() => Date.now() - 300_000),
    };

    const service = new ObservabilityService(
      prisma as never,
      operationsMonitoringService as never,
      productionSafetyService as never,
      configService as never,
      workerHeartbeatService as never,
    );

    return {
      service,
      prisma,
      productionSafetyService,
    };
  }

  it('deve marcar readiness como nao pronto quando safety de producao falha', async () => {
    const { service, prisma, productionSafetyService } = buildService({
      safetyFailure: new Error('Configuracao insegura'),
    });

    await expect(service.getReadiness()).resolves.toMatchObject({
      ready: false,
      status: 'not_ready',
      checks: {
        safety: {
          status: 'down',
          reason: 'Configuracao insegura',
        },
      },
    });
    expect(productionSafetyService.assertProductionSafety).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('deve consultar banco apenas apos validar safety de producao e retornar ready', async () => {
    const { service, prisma, productionSafetyService } = buildService();

    await expect(service.getReadiness()).resolves.toMatchObject({ ready: true, status: 'ready' });
    expect(productionSafetyService.assertProductionSafety).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });
});
