import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditAction,
  EscrowStatus,
  InboxEventStatus,
  OutboxEventStatus,
  ReconciliationMismatchType,
} from '@prisma/client';
import { WorkerHeartbeatService, WorkerHeartbeatState } from '../../../common/observability/worker-heartbeat.service';
import { ProductionSafetyService } from '../../../common/safety/production-safety.service';
import { sanitizePrometheusMetrics } from '../../../common/utils/prometheus-metrics.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { readOperationsMonitoringConfig } from '../../operations/application/operations-monitoring.config';
import { OperationsMonitoringService } from '../../operations/application/operations-monitoring.service';
import { readReconciliationWorkerConfig } from '../../reconciliation/application/reconciliation-operational.config';
import {
  readInboxRetryWorkerConfig,
  readOutboxWorkerConfig,
  readWebhookDispatcherWorkerConfig,
} from '../../webhooks/application/operational.config';

type ReadinessCheckStatus = 'up' | 'down' | 'starting';

type ReadinessReport = {
  ready: boolean;
  status: 'ready' | 'not_ready';
  checks: {
    safety: {
      status: ReadinessCheckStatus;
      reason?: string;
    };
    database: {
      status: ReadinessCheckStatus;
      latencyMs?: number;
      reason?: string;
    };
    migrations: {
      status: ReadinessCheckStatus;
      pendingCount: number;
      failedCount: number;
      reason?: string;
    };
    workers: {
      status: ReadinessCheckStatus;
      requiredHealthy: number;
      requiredTotal: number;
      details: Array<{
        name: string;
        enabled: boolean;
        required: boolean;
        status: ReadinessCheckStatus;
        intervalMs: number;
        staleAfterSeconds: number;
        failureCount: number;
        lastHeartbeatAt: string | null;
        lastSuccessAt: string | null;
        lastFailureAt: string | null;
        lastErrorCode: string | null;
        reason?: string;
      }>;
    };
    backlog: {
      status: ReadinessCheckStatus;
      outboxBacklog: number;
      outboxDeadLetter: number;
      inboxBacklog: number;
      inboxDeadLetter: number;
    };
    auditExport: {
      status: ReadinessCheckStatus;
      lagSeconds: number;
      failures: number;
    };
    reconciliation: {
      status: ReadinessCheckStatus;
      openMismatches: number;
      criticalOpenMismatches: number;
      ledgerUnbalancedTotal: number;
    };
  };
  timestamp: string;
};

type WorkerDefinition = {
  name: string;
  enabled: boolean;
  intervalMs: number;
  required: boolean;
};

type MetricsSnapshot = {
  generatedAt: string;
  outboxBacklog: number;
  outboxDeadLetter: number;
  outboxProcessing: number;
  outboxOldestProcessingAgeSeconds: number;
  inboxDeadLetter: number;
  inboxProcessing: number;
  inboxOldestProcessingAgeSeconds: number;
  paymentUnknown: number;
  reconciliationCriticalOpen: number;
  reconciliationMismatchOpen: number;
  authFailuresRecent: number;
  authFailuresTotal: number;
  physicalOtpLocked: number;
  auditExportLagSeconds: number;
  auditExportFailuresTotal: number;
  pspTimeoutTotal: number;
  pspUnknownTotal: number;
  ledgerUnbalancedTotal: number;
  escrowStatusCounts: Record<string, number>;
};

@Injectable()
export class ObservabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly operationsMonitoringService: OperationsMonitoringService,
    private readonly productionSafetyService: ProductionSafetyService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
  ) {}

  getLiveness() {
    return {
      status: 'ok',
      service: 'arkhe-core',
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<ReadinessReport> {
    const timestamp = new Date().toISOString();
    const safetyCheck = await this.buildSafetyCheck();

    if (safetyCheck.status === 'down') {
      return {
        ready: false,
        status: 'not_ready',
        checks: {
          safety: safetyCheck,
          database: {
            status: 'down',
            reason: 'Nao avaliado porque o safety de producao falhou.',
          },
          migrations: {
            status: 'down',
            pendingCount: 0,
            failedCount: 0,
            reason: 'Nao avaliado porque o safety de producao falhou.',
          },
          workers: {
            status: 'down',
            requiredHealthy: 0,
            requiredTotal: this.buildWorkerDefinitions().filter((worker) => worker.required).length,
            details: [],
          },
          backlog: {
            status: 'down',
            outboxBacklog: 0,
            outboxDeadLetter: 0,
            inboxBacklog: 0,
            inboxDeadLetter: 0,
          },
          auditExport: {
            status: 'down',
            lagSeconds: 0,
            failures: 0,
          },
          reconciliation: {
            status: 'down',
            openMismatches: 0,
            criticalOpenMismatches: 0,
            ledgerUnbalancedTotal: 0,
          },
        },
        timestamp,
      };
    }

    const databaseCheck = await this.buildDatabaseCheck();

    if (databaseCheck.status === 'down') {
      return {
        ready: false,
        status: 'not_ready',
        checks: {
          safety: safetyCheck,
          database: databaseCheck,
          migrations: {
            status: 'down',
            pendingCount: 0,
            failedCount: 0,
            reason: 'Nao avaliado por indisponibilidade do banco de dados.',
          },
          workers: {
            status: 'down',
            requiredHealthy: 0,
            requiredTotal: this.buildWorkerDefinitions().filter((worker) => worker.required).length,
            details: [],
          },
          backlog: {
            status: 'down',
            outboxBacklog: 0,
            outboxDeadLetter: 0,
            inboxBacklog: 0,
            inboxDeadLetter: 0,
          },
          auditExport: {
            status: 'down',
            lagSeconds: 0,
            failures: 0,
          },
          reconciliation: {
            status: 'down',
            openMismatches: 0,
            criticalOpenMismatches: 0,
            ledgerUnbalancedTotal: 0,
          },
        },
        timestamp,
      };
    }

    const operationsConfig = readOperationsMonitoringConfig(this.configService);
    const [migrationsCheck, workersCheck, dashboard, inboxBacklog, inboxDeadLetter, openMismatches, ledgerUnbalancedTotal] =
      await Promise.all([
        this.buildMigrationsCheck(),
        this.buildWorkersCheck(),
        this.operationsMonitoringService.getDashboard(),
        this.prisma.inboxEvent.count({
          where: {
            status: {
              in: [InboxEventStatus.FAILED, InboxEventStatus.DEAD_LETTER],
            },
          },
        }),
        this.prisma.inboxEvent.count({
          where: {
            status: InboxEventStatus.DEAD_LETTER,
          },
        }),
        this.prisma.reconciliationItem.count({
          where: {
            resolvedAt: null,
          },
        }),
        this.prisma.reconciliationItem.count({
          where: {
            mismatchType: ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE,
            resolvedAt: null,
          },
        }),
      ]);
    const auditExportHealth = await this.buildAuditExportHealth();
    const backlogStatus =
      dashboard.outbox.backlog < operationsConfig.outboxBacklogThreshold &&
      dashboard.outbox.deadLetter < operationsConfig.outboxDeadLetterThreshold &&
      inboxDeadLetter < this.getPositiveIntConfig('OPS_HEALTH_INBOX_DEAD_LETTER_THRESHOLD', 1) &&
      inboxBacklog < this.getPositiveIntConfig('OPS_HEALTH_INBOX_BACKLOG_THRESHOLD', 500)
        ? 'up'
        : 'down';
    const reconciliationStatus =
      dashboard.reconciliation.criticalOpenMismatches < operationsConfig.reconCriticalOpenThreshold &&
      ledgerUnbalancedTotal === 0
        ? 'up'
        : 'down';
    const ready =
      safetyCheck.status === 'up' &&
      databaseCheck.status === 'up' &&
      migrationsCheck.status === 'up' &&
      workersCheck.status === 'up' &&
      backlogStatus === 'up' &&
      auditExportHealth.status === 'up' &&
      reconciliationStatus === 'up';

    return {
      ready,
      status: ready ? 'ready' : 'not_ready',
      checks: {
        safety: safetyCheck,
        database: databaseCheck,
        migrations: migrationsCheck,
        workers: workersCheck,
        backlog: {
          status: backlogStatus,
          outboxBacklog: dashboard.outbox.backlog,
          outboxDeadLetter: dashboard.outbox.deadLetter,
          inboxBacklog,
          inboxDeadLetter,
        },
        auditExport: auditExportHealth,
        reconciliation: {
          status: reconciliationStatus,
          openMismatches,
          criticalOpenMismatches: dashboard.reconciliation.criticalOpenMismatches,
          ledgerUnbalancedTotal,
        },
      },
      timestamp,
    };
  }

  async buildPrometheusMetrics(): Promise<string> {
    const snapshot = await this.buildMetricsSnapshot();
    const lines = [
      '# HELP arkhe_outbox_backlog_total Total de eventos em backlog no outbox.',
      '# TYPE arkhe_outbox_backlog_total gauge',
      `arkhe_outbox_backlog_total ${snapshot.outboxBacklog}`,
      '# HELP arkhe_outbox_dead_letter_total Total de eventos em dead-letter no outbox.',
      '# TYPE arkhe_outbox_dead_letter_total gauge',
      `arkhe_outbox_dead_letter_total ${snapshot.outboxDeadLetter}`,
      '# HELP arkhe_outbox_processing_total Total de eventos em processamento no outbox.',
      '# TYPE arkhe_outbox_processing_total gauge',
      `arkhe_outbox_processing_total ${snapshot.outboxProcessing}`,
      '# HELP arkhe_outbox_processing_oldest_age_seconds Idade do evento PROCESSING mais antigo do outbox.',
      '# TYPE arkhe_outbox_processing_oldest_age_seconds gauge',
      `arkhe_outbox_processing_oldest_age_seconds ${snapshot.outboxOldestProcessingAgeSeconds}`,
      '# HELP arkhe_inbox_dead_letter_total Total de eventos em dead-letter na inbox.',
      '# TYPE arkhe_inbox_dead_letter_total gauge',
      `arkhe_inbox_dead_letter_total ${snapshot.inboxDeadLetter}`,
      '# HELP arkhe_inbox_processing_total Total de eventos em processamento na inbox.',
      '# TYPE arkhe_inbox_processing_total gauge',
      `arkhe_inbox_processing_total ${snapshot.inboxProcessing}`,
      '# HELP arkhe_inbox_processing_oldest_age_seconds Idade do evento PROCESSING mais antigo da inbox.',
      '# TYPE arkhe_inbox_processing_oldest_age_seconds gauge',
      `arkhe_inbox_processing_oldest_age_seconds ${snapshot.inboxOldestProcessingAgeSeconds}`,
      '# HELP arkhe_payment_unknown_total Payment instructions em estado UNKNOWN.',
      '# TYPE arkhe_payment_unknown_total gauge',
      `arkhe_payment_unknown_total ${snapshot.paymentUnknown}`,
      '# HELP arkhe_psp_unknown_total Total de instrucoes com estado PSP UNKNOWN.',
      '# TYPE arkhe_psp_unknown_total gauge',
      `arkhe_psp_unknown_total ${snapshot.pspUnknownTotal}`,
      '# HELP arkhe_psp_timeout_total Total de timeouts observados na comunicacao com PSP.',
      '# TYPE arkhe_psp_timeout_total gauge',
      `arkhe_psp_timeout_total ${snapshot.pspTimeoutTotal}`,
      '# HELP arkhe_reconciliation_critical_open_total Mismatches criticos abertos.',
      '# TYPE arkhe_reconciliation_critical_open_total gauge',
      `arkhe_reconciliation_critical_open_total ${snapshot.reconciliationCriticalOpen}`,
      '# HELP arkhe_reconciliation_mismatch_total Total de mismatches abertos na reconciliacao.',
      '# TYPE arkhe_reconciliation_mismatch_total gauge',
      `arkhe_reconciliation_mismatch_total ${snapshot.reconciliationMismatchOpen}`,
      '# HELP arkhe_partner_auth_failures_total Total de falhas de autenticacao de parceiros.',
      '# TYPE arkhe_partner_auth_failures_total gauge',
      `arkhe_partner_auth_failures_total ${snapshot.authFailuresTotal}`,
      '# HELP arkhe_auth_failures_recent_total Falhas recentes de autenticacao.',
      '# TYPE arkhe_auth_failures_recent_total gauge',
      `arkhe_auth_failures_recent_total ${snapshot.authFailuresRecent}`,
      '# HELP arkhe_physical_otp_locked_total Escrows PHYSICAL_OTP com lock ativo.',
      '# TYPE arkhe_physical_otp_locked_total gauge',
      `arkhe_physical_otp_locked_total ${snapshot.physicalOtpLocked}`,
      '# HELP arkhe_audit_export_lag_seconds Lag entre logs de auditoria e o ultimo checkpoint exportado.',
      '# TYPE arkhe_audit_export_lag_seconds gauge',
      `arkhe_audit_export_lag_seconds ${snapshot.auditExportLagSeconds}`,
      '# HELP arkhe_audit_export_failures_total Total de falhas observadas no worker de exportacao de auditoria.',
      '# TYPE arkhe_audit_export_failures_total gauge',
      `arkhe_audit_export_failures_total ${snapshot.auditExportFailuresTotal}`,
      '# HELP arkhe_ledger_unbalanced_total Total de mismatches abertos de ledger desbalanceado.',
      '# TYPE arkhe_ledger_unbalanced_total gauge',
      `arkhe_ledger_unbalanced_total ${snapshot.ledgerUnbalancedTotal}`,
      '# HELP arkhe_escrow_transactions_by_status Total de escrows por estado.',
      '# TYPE arkhe_escrow_transactions_by_status gauge',
      ...Object.values(EscrowStatus).map(
        (status) => `arkhe_escrow_transactions_by_status{status="${status}"} ${snapshot.escrowStatusCounts[status] ?? 0}`,
      ),
    ];

    return sanitizePrometheusMetrics(`${lines.join('\n')}\n`);
  }

  private async buildMetricsSnapshot(): Promise<MetricsSnapshot> {
    const dashboard = await this.operationsMonitoringService.getDashboard();
    const operationsConfig = readOperationsMonitoringConfig(this.configService);
    const [outboxProcessing, outboxOldestProcessing, inboxProcessing, inboxOldestProcessing, inboxDeadLetter, authFailuresTotal, pspTimeoutTotal, ledgerUnbalancedTotal, reconciliationMismatchOpen, escrowRows] =
      await Promise.all([
        this.prisma.outboxEvent.count({
          where: {
            status: OutboxEventStatus.PROCESSING,
          },
        }),
        this.prisma.outboxEvent.findFirst({
          where: {
            status: OutboxEventStatus.PROCESSING,
          },
          orderBy: [{ lockedAt: 'asc' }, { createdAt: 'asc' }],
          select: { lockedAt: true, createdAt: true },
        }),
        this.prisma.inboxEvent.count({
          where: {
            status: InboxEventStatus.PROCESSING,
          },
        }),
        this.prisma.inboxEvent.findFirst({
          where: {
            status: InboxEventStatus.PROCESSING,
          },
          orderBy: [{ lockedAt: 'asc' }, { createdAt: 'asc' }],
          select: { lockedAt: true, createdAt: true },
        }),
        this.prisma.inboxEvent.count({
          where: {
            status: InboxEventStatus.DEAD_LETTER,
          },
        }),
        this.prisma.auditLog.count({
          where: {
            action: AuditAction.PARTNER_AUTH_FAILED,
          },
        }),
        this.prisma.paymentInstruction.count({
          where: {
            OR: [
              {
                failureCode: 'PROVIDER_DISPATCH_TIMEOUT',
              },
              {
                failureMessage: {
                  contains: 'timeout',
                  mode: 'insensitive',
                },
              },
            ],
          },
        }),
        this.prisma.reconciliationItem.count({
          where: {
            mismatchType: ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE,
            resolvedAt: null,
          },
        }),
        this.prisma.reconciliationItem.count({
          where: {
            resolvedAt: null,
          },
        }),
        this.prisma.escrowTransaction.groupBy({
          by: ['status'],
          _count: {
            status: true,
          },
        }),
      ]);
    const auditExportHealth = await this.buildAuditExportHealth();
    const now = Date.now();
    const outboxOldestProcessingAgeSeconds = outboxOldestProcessing?.lockedAt
      ? Math.max(0, Math.floor((now - outboxOldestProcessing.lockedAt.getTime()) / 1000))
      : outboxOldestProcessing?.createdAt
        ? Math.max(0, Math.floor((now - outboxOldestProcessing.createdAt.getTime()) / 1000))
        : 0;
    const inboxOldestProcessingAgeSeconds = inboxOldestProcessing?.lockedAt
      ? Math.max(0, Math.floor((now - inboxOldestProcessing.lockedAt.getTime()) / 1000))
      : inboxOldestProcessing?.createdAt
        ? Math.max(0, Math.floor((now - inboxOldestProcessing.createdAt.getTime()) / 1000))
        : 0;

    return {
      generatedAt: new Date().toISOString(),
      outboxBacklog: dashboard.outbox.backlog,
      outboxDeadLetter: dashboard.outbox.deadLetter,
      outboxProcessing,
      outboxOldestProcessingAgeSeconds,
      inboxDeadLetter,
      inboxProcessing,
      inboxOldestProcessingAgeSeconds,
      paymentUnknown: dashboard.paymentInstructions.unknown,
      reconciliationCriticalOpen: dashboard.reconciliation.criticalOpenMismatches,
      reconciliationMismatchOpen,
      authFailuresRecent: dashboard.auth.recentFailures,
      authFailuresTotal,
      physicalOtpLocked: dashboard.physicalOtp.lockedCount,
      auditExportLagSeconds: auditExportHealth.lagSeconds,
      auditExportFailuresTotal: auditExportHealth.failures,
      pspTimeoutTotal,
      pspUnknownTotal: dashboard.paymentInstructions.unknown,
      ledgerUnbalancedTotal,
      escrowStatusCounts: Object.fromEntries(
        escrowRows.map((row) => [row.status, row._count.status]),
      ) as Record<string, number>,
    };
  }

  private async buildSafetyCheck(): Promise<{ status: ReadinessCheckStatus; reason?: string }> {
    try {
      await this.productionSafetyService.assertProductionSafety();
      return {
        status: 'up',
      };
    } catch (error) {
      return {
        status: 'down',
        reason: error instanceof Error ? error.message : 'Falha nas validacoes de safety de producao.',
      };
    }
  }

  private async buildDatabaseCheck(): Promise<{ status: ReadinessCheckStatus; latencyMs?: number; reason?: string }> {
    const startedAt = Date.now();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'up',
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Date.now() - startedAt,
        reason: error instanceof Error ? error.message : 'Falha ao consultar banco de dados.',
      };
    }
  }

  private async buildMigrationsCheck(): Promise<{
    status: ReadinessCheckStatus;
    pendingCount: number;
    failedCount: number;
    reason?: string;
  }> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ pending_count: unknown; failed_count: unknown }>>`
        SELECT
          COUNT(*) FILTER (WHERE finished_at IS NULL) AS pending_count,
          COUNT(*) FILTER (WHERE rolled_back_at IS NOT NULL) AS failed_count
        FROM "_prisma_migrations"
      `;
      const row = rows[0] ?? { pending_count: 0, failed_count: 0 };
      const pendingCount = this.toInt(row.pending_count);
      const failedCount = this.toInt(row.failed_count);

      return {
        status: pendingCount === 0 && failedCount === 0 ? 'up' : 'down',
        pendingCount,
        failedCount,
      };
    } catch (error) {
      return {
        status: 'down',
        pendingCount: 0,
        failedCount: 0,
        reason: error instanceof Error ? error.message : 'Falha ao validar estado das migrations.',
      };
    }
  }

  private async buildWorkersCheck(): Promise<ReadinessReport['checks']['workers']> {
    const now = Date.now();
    const startupGraceMs = this.getPositiveIntConfig('OPS_HEALTH_WORKER_STARTUP_GRACE_SECONDS', 180) * 1000;
    const heartbeatTimeoutMs = this.getPositiveIntConfig('WORKER_HEARTBEAT_TIMEOUT_MS', 0);
    const definitions = this.buildWorkerDefinitions();
    const details = definitions.map((definition) => {
      const state = this.workerHeartbeatService.getState(definition.name);
      const staleAfterMs = heartbeatTimeoutMs > 0
        ? heartbeatTimeoutMs
        : Math.max(definition.intervalMs * 3, startupGraceMs);
      const status = this.resolveWorkerStatus({
        definition,
        state,
        now,
        staleAfterMs,
        startupGraceMs,
      });

      return {
        name: definition.name,
        enabled: definition.enabled,
        required: definition.required,
        status: status.status,
        intervalMs: definition.intervalMs,
        staleAfterSeconds: Math.floor(staleAfterMs / 1000),
        failureCount: state?.failureCount ?? 0,
        lastHeartbeatAt: this.toIso(state?.lastHeartbeatAtMs),
        lastSuccessAt: this.toIso(state?.lastSuccessAtMs),
        lastFailureAt: this.toIso(state?.lastFailureAtMs),
        lastErrorCode: state?.lastErrorCode ?? null,
        reason: status.reason,
      };
    });
    const requiredDetails = details.filter((detail) => detail.required);
    const requiredHealthy = requiredDetails.filter((detail) => detail.status === 'up').length;

    return {
      status: requiredHealthy === requiredDetails.length ? 'up' : 'down',
      requiredHealthy,
      requiredTotal: requiredDetails.length,
      details,
    };
  }

  private resolveWorkerStatus(input: {
    definition: WorkerDefinition;
    state: WorkerHeartbeatState | undefined;
    now: number;
    staleAfterMs: number;
    startupGraceMs: number;
  }): { status: ReadinessCheckStatus; reason?: string } {
    if (!input.definition.enabled) {
      return {
        status: 'down',
        reason: 'Worker desativado por configuracao.',
      };
    }

    if (!input.state?.lastSuccessAtMs) {
      const uptimeMs = input.now - this.workerHeartbeatService.getBootAtMs();
      if (uptimeMs <= input.startupGraceMs) {
        return {
          status: 'starting',
          reason: 'Aguardando primeiro heartbeat do worker.',
        };
      }

      return {
        status: 'down',
        reason: 'Worker sem heartbeat de sucesso dentro da janela esperada.',
      };
    }

    if (
      input.state.lastFailureAtMs &&
      input.state.lastFailureAtMs > input.state.lastSuccessAtMs &&
      input.now - input.state.lastFailureAtMs <= input.staleAfterMs
    ) {
      return {
        status: 'down',
        reason: `Ultima execucao falhou com codigo ${input.state.lastErrorCode ?? 'WORKER_FAILURE'}.`,
      };
    }

    if (input.now - input.state.lastSuccessAtMs > input.staleAfterMs) {
      return {
        status: 'down',
        reason: 'Heartbeat do worker esta stale para o intervalo configurado.',
      };
    }

    return {
      status: 'up',
    };
  }

  private async buildAuditExportHealth(): Promise<{
    status: ReadinessCheckStatus;
    lagSeconds: number;
    failures: number;
  }> {
    const lagThresholdSeconds = this.getPositiveIntConfig('OPS_HEALTH_AUDIT_EXPORT_LAG_THRESHOLD_SECONDS', 900);
    const [lastBatch, lastAuditLog] = await Promise.all([
      this.prisma.auditExportBatch.findFirst({
        orderBy: [{ exportedAt: 'desc' }],
        select: {
          toCreatedAt: true,
        },
      }),
      this.prisma.auditLog.findFirst({
        orderBy: [{ createdAt: 'desc' }],
        select: {
          createdAt: true,
        },
      }),
    ]);
    const auditExportState = this.workerHeartbeatService.getState('audit-export');
    const failures = auditExportState?.failureCount ?? 0;
    const hasRecentFailure =
      !!auditExportState &&
      !!auditExportState.lastFailureAtMs &&
      (!auditExportState.lastSuccessAtMs || auditExportState.lastFailureAtMs > auditExportState.lastSuccessAtMs);
    let lagSeconds = 0;

    if (lastAuditLog) {
      if (!lastBatch) {
        lagSeconds = Math.max(0, Math.floor((Date.now() - lastAuditLog.createdAt.getTime()) / 1000));
      } else if (lastAuditLog.createdAt > lastBatch.toCreatedAt) {
        lagSeconds = Math.max(0, Math.floor((Date.now() - lastBatch.toCreatedAt.getTime()) / 1000));
      }
    }

    return {
      status: lagSeconds <= lagThresholdSeconds && !hasRecentFailure ? 'up' : 'down',
      lagSeconds,
      failures,
    };
  }

  private buildWorkerDefinitions(): WorkerDefinition[] {
    const outboxConfig = readOutboxWorkerConfig(this.configService);
    const inboxConfig = readInboxRetryWorkerConfig(this.configService);
    const webhookConfig = readWebhookDispatcherWorkerConfig(this.configService);
    const reconciliationConfig = readReconciliationWorkerConfig(this.configService);
    const operationsConfig = readOperationsMonitoringConfig(this.configService);

    return [
      {
        name: 'outbox',
        enabled: outboxConfig.enabled,
        intervalMs: outboxConfig.intervalMs,
        required: true,
      },
      {
        name: 'inbox-retry',
        enabled: inboxConfig.enabled,
        intervalMs: inboxConfig.intervalMs,
        required: true,
      },
      {
        name: 'webhook-dispatcher',
        enabled: webhookConfig.enabled,
        intervalMs: webhookConfig.intervalMs,
        required: true,
      },
      {
        name: 'reconciliation',
        enabled: reconciliationConfig.enabled,
        intervalMs: 60_000,
        required: true,
      },
      {
        name: 'audit-export',
        enabled: this.isEnabled('AUDIT_EXPORT_AUTO_ENABLED', false),
        intervalMs: 60_000,
        required: true,
      },
      {
        name: 'operations-monitoring',
        enabled: operationsConfig.workerEnabled,
        intervalMs: 60_000,
        required: true,
      },
      {
        name: 'escrow-inspection-window',
        enabled: this.isEnabled('ESCROW_INSPECTION_WORKER_ENABLED', true),
        intervalMs: 60_000,
        required: true,
      },
      {
        name: 'deposit-expiration',
        enabled: this.isEnabled('DEPOSIT_EXPIRATION_WORKER_ENABLED', true),
        intervalMs: 60_000,
        required: true,
      },
    ];
  }

  private isEnabled(key: string, fallback: boolean): boolean {
    const raw = (this.configService.get<string>(key) ?? String(fallback)).trim().toLowerCase();
    return raw === 'true';
  }

  private getPositiveIntConfig(key: string, fallback: number): number {
    const parsed = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }

    return Math.floor(parsed);
  }

  private toInt(value: unknown): number {
    const parsed = Number(value ?? 0);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return 0;
    }

    return Math.floor(parsed);
  }

  private toIso(value: number | null | undefined): string | null {
    if (typeof value !== 'number') {
      return null;
    }

    return new Date(value).toISOString();
  }
}
