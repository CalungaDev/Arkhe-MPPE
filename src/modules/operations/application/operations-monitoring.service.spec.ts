jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  AuditAction: {
    PARTNER_AUTH_FAILED: 'PARTNER_AUTH_FAILED',
  },
  EscrowStatus: {
    PENDING_DEPOSIT: 'PENDING_DEPOSIT',
    FUNDS_SECURED: 'FUNDS_SECURED',
    DEPOSIT_FAILED: 'DEPOSIT_FAILED',
    DEPOSIT_EXPIRED: 'DEPOSIT_EXPIRED',
    DISPATCHED: 'DISPATCHED',
    DELIVERED: 'DELIVERED',
    RELEASE_PENDING: 'RELEASE_PENDING',
    RELEASE_FAILED: 'RELEASE_FAILED',
    COMPLETED: 'COMPLETED',
    DISPUTE: 'DISPUTE',
    REFUND_PENDING: 'REFUND_PENDING',
    REFUND_FAILED: 'REFUND_FAILED',
    REFUNDED: 'REFUNDED',
    CANCELLED: 'CANCELLED',
    MANUAL_REVIEW: 'MANUAL_REVIEW',
  },
  InboxEventStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    PROCESSED: 'PROCESSED',
    FAILED: 'FAILED',
    DEAD_LETTER: 'DEAD_LETTER',
  },
  OutboxEventStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SENT: 'SENT',
    FAILED: 'FAILED',
    DEAD_LETTER: 'DEAD_LETTER',
  },
  PaymentInstructionStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SUCCEEDED: 'SUCCEEDED',
    FAILED: 'FAILED',
    UNKNOWN: 'UNKNOWN',
  },
  ReconciliationSeverity: {
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
    CRITICAL: 'CRITICAL',
  },
  Prisma: {
    TransactionIsolationLevel: {
      Serializable: 'Serializable',
    },
  },
}));

import { OperationsMonitoringService } from './operations-monitoring.service';

describe('OperationsMonitoringService', () => {
  it('deve gerar alertas quando thresholds forem excedidos', async () => {
    const prisma = {
      outboxEvent: {
        count: jest
          .fn()
          .mockResolvedValueOnce(600)
          .mockResolvedValueOnce(200)
          .mockResolvedValueOnce(5)
          .mockResolvedValueOnce(12),
        findFirst: jest.fn(async () => ({ createdAt: new Date(Date.now() - 3600 * 1000) })),
      },
      paymentInstruction: {
        count: jest.fn(async () => 10),
        findFirst: jest.fn(async () => ({ updatedAt: new Date(Date.now() - 1200 * 1000) })),
      },
      inboxEvent: {
        count: jest.fn(async () => 3),
        findFirst: jest.fn(async () => ({ lockedAt: new Date(Date.now() - 2400 * 1000), createdAt: new Date(Date.now() - 2400 * 1000) })),
      },
      reconciliationItem: {
        count: jest.fn(async () => 3),
      },
      auditLog: {
        count: jest.fn(async () => 25),
      },
      escrowTransaction: {
        count: jest
          .fn()
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0),
        findFirst: jest.fn(async () => ({ dispatchedAt: new Date(Date.now() - 4000 * 1000) })),
        findMany: jest.fn(async () => []),
      },
    };

    const configService = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          OPS_ALERT_OUTBOX_BACKLOG_THRESHOLD: '500',
          OPS_ALERT_OUTBOX_DEAD_LETTER_THRESHOLD: '1',
          OPS_ALERT_UNKNOWN_AGE_SECONDS_THRESHOLD: '900',
          OPS_ALERT_RECON_CRITICAL_OPEN_THRESHOLD: '1',
          OPS_ALERT_AUTH_FAILURE_THRESHOLD: '20',
          OPS_AUTH_FAILURE_WINDOW_SECONDS: '300',
          OPS_ALERT_DIGITAL_P2P_DISPATCH_AGE_SECONDS_THRESHOLD: '1800',
          OPS_ALERT_PHYSICAL_OTP_LOCKED_THRESHOLD: '1',
        };

        return values[key];
      }),
    };

    const service = new OperationsMonitoringService(prisma as never, configService as never);

    const alerts = await service.evaluateAlerts();
    const codes = alerts.map((a) => a.code);

    expect(codes).toContain('OUTBOX_BACKLOG_HIGH');
    expect(codes).toContain('OUTBOX_DEAD_LETTER_PRESENT');
    expect(codes).toContain('UNKNOWN_STALE');
    expect(codes).toContain('RECON_CRITICAL_OPEN');
    expect(codes).toContain('AUTH_FAILURE_SPIKE');
    expect(codes).toContain('DIGITAL_P2P_DISPATCH_STALE');
    expect(codes).toContain('PHYSICAL_OTP_LOCKED_PRESENT');
  });

  it('deve evitar relogar alerta sem mudanca e registrar resolucao', async () => {
    const evaluateAlertsMock = jest
      .fn()
      .mockResolvedValueOnce([
        {
          code: 'OUTBOX_DEAD_LETTER_PRESENT',
          level: 'CRITICAL',
          message: 'Eventos em DEAD_LETTER exigem intervencao operacional.',
          value: 18,
          threshold: 1,
        },
      ])
      .mockResolvedValueOnce([
        {
          code: 'OUTBOX_DEAD_LETTER_PRESENT',
          level: 'CRITICAL',
          message: 'Eventos em DEAD_LETTER exigem intervencao operacional.',
          value: 18,
          threshold: 1,
        },
      ])
      .mockResolvedValueOnce([]);

    const service = new OperationsMonitoringService({} as never, { get: jest.fn() } as never);
    service.evaluateAlerts = evaluateAlertsMock;

    const loggerErrorMock = jest.fn();
    const loggerWarnMock = jest.fn();
    const loggerLogMock = jest.fn();
    const serviceWithLogger = service as unknown as {
      logger: {
        error: jest.Mock;
        warn: jest.Mock;
        log: jest.Mock;
      };
    };
    serviceWithLogger.logger.error = loggerErrorMock;
    serviceWithLogger.logger.warn = loggerWarnMock;
    serviceWithLogger.logger.log = loggerLogMock;

    await service.runAlertingCycle();
    await service.runAlertingCycle();
    await service.runAlertingCycle();

    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
    expect(loggerWarnMock).not.toHaveBeenCalled();
    expect(loggerLogMock).toHaveBeenCalledTimes(1);
    expect(loggerLogMock).toHaveBeenCalledWith(
      expect.stringContaining('"operation":"ops.alert.resolve"'),
    );
    expect(loggerLogMock.mock.calls[0][0]).toContain('"errorCode":"OUTBOX_DEAD_LETTER_PRESENT"');
  });

  it('deve relogar alerta ativo no intervalo de lembrete', async () => {
    const evaluateAlertsMock = jest.fn().mockResolvedValue([
      {
        code: 'RECON_CRITICAL_OPEN',
        level: 'CRITICAL',
        message: 'Existem mismatches CRITICAL em aberto na reconciliacao.',
        value: 2,
        threshold: 1,
      },
    ]);

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OPS_ALERT_REMINDER_SECONDS') {
          return '60';
        }

        return undefined;
      }),
    };

    const nowSpy = jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(30_000)
      .mockReturnValueOnce(61_000);

    const service = new OperationsMonitoringService({} as never, configService as never);
    service.evaluateAlerts = evaluateAlertsMock;

    const loggerErrorMock = jest.fn();
    const serviceWithLogger = service as unknown as {
      logger: {
        error: jest.Mock;
        warn: jest.Mock;
        log: jest.Mock;
      };
    };
    serviceWithLogger.logger.error = loggerErrorMock;
    serviceWithLogger.logger.warn = jest.fn();
    serviceWithLogger.logger.log = jest.fn();

    await service.runAlertingCycle();
    await service.runAlertingCycle();
    await service.runAlertingCycle();

    expect(loggerErrorMock).toHaveBeenCalledTimes(2);
    expect(loggerErrorMock.mock.calls[0][0]).toContain('atualizacao=NOVO_ALERTA');
    expect(loggerErrorMock.mock.calls[1][0]).toContain('atualizacao=LEMBRETE');

    nowSpy.mockRestore();
  });
});
