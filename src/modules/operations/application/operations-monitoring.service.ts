import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditAction, EscrowStatus, InboxEventStatus, OutboxEventStatus, PaymentInstructionStatus, Prisma, ReconciliationSeverity } from '@prisma/client';
import { buildStructuredLog } from '../../../common/observability/observability-log.util';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { HttpErrorCounterService } from '../../../common/observability/http-error-counter.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { readOperationsMonitoringConfig } from './operations-monitoring.config';
import { InspectionWindowQueryDto } from '../interfaces/dto/inspection-window-query.dto';

type OpsAlertLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type OpsAlert = {
  code: string;
  level: OpsAlertLevel;
  message: string;
  value: number;
  threshold: number;
};

@Injectable()
export class OperationsMonitoringService {
  private readonly logger = new Logger(OperationsMonitoringService.name);
  private readonly activeAlerts = new Map<string, { signature: string; lastLoggedAtMs: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly workerHeartbeatService: WorkerHeartbeatService,
    private readonly httpErrorCounterService: HttpErrorCounterService,
  ) {}

  async getDashboard() {
    const now = Date.now();
    const config = readOperationsMonitoringConfig(this.configService);
    const inspectionWindowSeconds = this.getPositiveIntConfig('ESCROW_INSPECTION_WINDOW_SECONDS', 48 * 60 * 60);
    const inspectionPreviewLimit = this.getPositiveIntConfig('ESCROW_INSPECTION_DASHBOARD_PREVIEW_LIMIT', 10);
    const inspectionCutoff = new Date(now - inspectionWindowSeconds * 1000);

    const [
      outboxPending,
      outboxFailed,
      outboxDeadLetter,
      outboxProcessing,
      oldestOutbox,
      oldestOutboxProcessing,
      unknownInstructions,
      oldestUnknownInstruction,
      inboxProcessing,
      oldestInboxProcessing,
      criticalOpenMismatches,
      recentAuthFailures,
      digitalP2pDispatchedCount,
      oldestDigitalP2pDispatched,
      physicalOtpLockedCount,
      inspectionActiveCount,
      inspectionExpiredCount,
      inspectionDelivered,
    ] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { status: OutboxEventStatus.PENDING } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxEventStatus.FAILED } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxEventStatus.DEAD_LETTER } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxEventStatus.PROCESSING } }),
      this.prisma.outboxEvent.findFirst({
        where: {
          status: {
            in: [OutboxEventStatus.PENDING, OutboxEventStatus.FAILED],
          },
        },
        orderBy: [{ createdAt: 'asc' }],
        select: { createdAt: true },
      }),
      this.prisma.outboxEvent.findFirst({
        where: {
          status: OutboxEventStatus.PROCESSING,
        },
        orderBy: [{ lockedAt: 'asc' }, { createdAt: 'asc' }],
        select: { lockedAt: true, createdAt: true },
      }),
      this.prisma.paymentInstruction.count({
        where: {
          status: PaymentInstructionStatus.UNKNOWN,
        },
      }),
      this.prisma.paymentInstruction.findFirst({
        where: {
          status: PaymentInstructionStatus.UNKNOWN,
        },
        orderBy: [{ updatedAt: 'asc' }],
        select: { updatedAt: true },
      }),
      this.prisma.inboxEvent.count({ where: { status: InboxEventStatus.PROCESSING } }),
      this.prisma.inboxEvent.findFirst({
        where: {
          status: InboxEventStatus.PROCESSING,
        },
        orderBy: [{ lockedAt: 'asc' }, { createdAt: 'asc' }],
        select: { lockedAt: true, createdAt: true },
      }),
      this.prisma.reconciliationItem.count({
        where: {
          severity: ReconciliationSeverity.CRITICAL,
          resolvedAt: null,
        },
      }),
      this.prisma.auditLog.count({
        where: {
          action: AuditAction.PARTNER_AUTH_FAILED,
          createdAt: {
            gte: new Date(now - config.authFailureWindowSeconds * 1000),
          },
        },
      }),
      this.prisma.escrowTransaction.count({
        where: {
          status: EscrowStatus.DISPATCHED,
          metadata: {
            path: ['escrowStrategy'],
            equals: 'DIGITAL_P2P',
          },
        },
      }),
      this.prisma.escrowTransaction.findFirst({
        where: {
          status: EscrowStatus.DISPATCHED,
          metadata: {
            path: ['escrowStrategy'],
            equals: 'DIGITAL_P2P',
          },
        },
        orderBy: [{ dispatchedAt: 'asc' }],
        select: { dispatchedAt: true },
      }),
      this.prisma.escrowTransaction.count({
        where: {
          status: EscrowStatus.FUNDS_SECURED,
          metadata: {
            path: ['escrowStrategy'],
            equals: 'PHYSICAL_OTP',
          },
        },
      }),
      this.prisma.escrowTransaction.count({
        where: {
          status: EscrowStatus.DELIVERED,
          deliveredAt: {
            gt: inspectionCutoff,
          },
        },
      }),
      this.prisma.escrowTransaction.count({
        where: {
          status: EscrowStatus.DELIVERED,
          deliveredAt: {
            lte: inspectionCutoff,
          },
        },
      }),
      this.prisma.escrowTransaction.findMany({
        where: {
          status: EscrowStatus.DELIVERED,
          deliveredAt: {
            not: null,
          },
        },
        select: {
          id: true,
          partnerId: true,
          deliveredAt: true,
        },
        orderBy: [{ deliveredAt: 'asc' }],
        take: inspectionPreviewLimit,
      }),
    ]);

    const outboxBacklog = outboxPending + outboxFailed + outboxDeadLetter;
    const oldestOutboxAgeSeconds = oldestOutbox
      ? Math.max(0, Math.floor((now - oldestOutbox.createdAt.getTime()) / 1000))
      : 0;
    const oldestOutboxProcessingAgeSeconds = oldestOutboxProcessing?.lockedAt
      ? Math.max(0, Math.floor((now - oldestOutboxProcessing.lockedAt.getTime()) / 1000))
      : oldestOutboxProcessing?.createdAt
        ? Math.max(0, Math.floor((now - oldestOutboxProcessing.createdAt.getTime()) / 1000))
        : 0;
    const oldestUnknownAgeSeconds = oldestUnknownInstruction
      ? Math.max(0, Math.floor((now - oldestUnknownInstruction.updatedAt.getTime()) / 1000))
      : 0;
    const oldestInboxProcessingAgeSeconds = oldestInboxProcessing?.lockedAt
      ? Math.max(0, Math.floor((now - oldestInboxProcessing.lockedAt.getTime()) / 1000))
      : oldestInboxProcessing?.createdAt
        ? Math.max(0, Math.floor((now - oldestInboxProcessing.createdAt.getTime()) / 1000))
        : 0;
    const oldestDigitalP2pDispatchedAgeSeconds = oldestDigitalP2pDispatched?.dispatchedAt
      ? Math.max(0, Math.floor((now - oldestDigitalP2pDispatched.dispatchedAt.getTime()) / 1000))
      : 0;

    return {
      generatedAt: new Date(now).toISOString(),
      outbox: {
        pending: outboxPending,
        failed: outboxFailed,
        deadLetter: outboxDeadLetter,
        processing: outboxProcessing,
        backlog: outboxBacklog,
        oldestBacklogAgeSeconds: oldestOutboxAgeSeconds,
        oldestProcessingAgeSeconds: oldestOutboxProcessingAgeSeconds,
      },
      paymentInstructions: {
        unknown: unknownInstructions,
        oldestUnknownAgeSeconds,
      },
      reconciliation: {
        criticalOpenMismatches,
      },
      auth: {
        recentFailures: recentAuthFailures,
      },
      inbox: {
        processing: inboxProcessing,
        oldestProcessingAgeSeconds: oldestInboxProcessingAgeSeconds,
      },
      digitalP2p: {
        dispatchedCount: digitalP2pDispatchedCount,
        oldestDispatchedAgeSeconds: oldestDigitalP2pDispatchedAgeSeconds,
      },
      physicalOtp: {
        lockedCount: physicalOtpLockedCount,
      },
      inspectionWindow: {
        windowSeconds: inspectionWindowSeconds,
        activeCount: inspectionActiveCount,
        expiredAwaitingAutoReleaseCount: inspectionExpiredCount,
        delivered: inspectionDelivered.map((escrow) => {
          const deliveredAtMs = escrow.deliveredAt?.getTime() ?? now;
          const elapsedSeconds = Math.max(0, Math.floor((now - deliveredAtMs) / 1000));
          const remainingSeconds = Math.max(0, inspectionWindowSeconds - elapsedSeconds);
          return {
            escrowId: escrow.id,
            partnerId: escrow.partnerId,
            deliveredAt: escrow.deliveredAt?.toISOString() ?? null,
            elapsedSeconds,
            remainingSeconds,
            inspectionExpired: remainingSeconds === 0,
          };
        }),
      },
    };
  }

  async getInspectionWindowDashboard(input: InspectionWindowQueryDto = {}) {
    const now = Date.now();
    const inspectionWindowSeconds = this.getPositiveIntConfig('ESCROW_INSPECTION_WINDOW_SECONDS', 48 * 60 * 60);
    const defaultPageSize = this.getPositiveIntConfig('ESCROW_INSPECTION_DASHBOARD_PREVIEW_LIMIT', 10);
    const page = input.page ?? 1;
    const pageSize = input.pageSize ?? defaultPageSize;
    const skip = (page - 1) * pageSize;
    const inspectionCutoff = new Date(now - inspectionWindowSeconds * 1000);

    const where: Prisma.EscrowTransactionWhereInput = {
      status: EscrowStatus.DELIVERED,
      deliveredAt: { not: null },
      ...(input.partnerId ? { partnerId: input.partnerId } : {}),
    };

    const [total, activeCount, expiredAwaitingAutoReleaseCount, delivered] = await Promise.all([
      this.prisma.escrowTransaction.count({ where }),
      this.prisma.escrowTransaction.count({
        where: {
          ...where,
          deliveredAt: { gt: inspectionCutoff },
        },
      }),
      this.prisma.escrowTransaction.count({
        where: {
          ...where,
          deliveredAt: { lte: inspectionCutoff },
        },
      }),
      this.prisma.escrowTransaction.findMany({
        where,
        select: {
          id: true,
          partnerId: true,
          deliveredAt: true,
        },
        orderBy: [{ deliveredAt: 'asc' }],
        skip,
        take: pageSize,
      }),
    ]);

    return {
      generatedAt: new Date(now).toISOString(),
      filters: {
        partnerId: input.partnerId ?? null,
      },
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasNextPage: skip + delivered.length < total,
      },
      inspectionWindow: {
        windowSeconds: inspectionWindowSeconds,
        activeCount,
        expiredAwaitingAutoReleaseCount,
        delivered: delivered.map((escrow) => {
          const deliveredAtMs = escrow.deliveredAt?.getTime() ?? now;
          const elapsedSeconds = Math.max(0, Math.floor((now - deliveredAtMs) / 1000));
          const remainingSeconds = Math.max(0, inspectionWindowSeconds - elapsedSeconds);
          return {
            escrowId: escrow.id,
            partnerId: escrow.partnerId,
            deliveredAt: escrow.deliveredAt?.toISOString() ?? null,
            elapsedSeconds,
            remainingSeconds,
            inspectionExpired: remainingSeconds === 0,
          };
        }),
      },
    };
  }

  async evaluateAlerts(): Promise<OpsAlert[]> {
    const dashboard = await this.getDashboard();
    const config = readOperationsMonitoringConfig(this.configService);
    const alerts: OpsAlert[] = [];
    const now = Date.now();

    this.pushAlertIfExceeded(alerts, {
      code: 'OUTBOX_BACKLOG_HIGH',
      level: 'HIGH',
      value: dashboard.outbox.backlog,
      threshold: config.outboxBacklogThreshold,
      message: 'Backlog do outbox acima do limite operacional.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'OUTBOX_DEAD_LETTER_PRESENT',
      level: 'CRITICAL',
      value: dashboard.outbox.deadLetter,
      threshold: config.outboxDeadLetterThreshold,
      message: 'Eventos em DEAD_LETTER exigem intervencao operacional.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'OUTBOX_STALE_PROCESSING',
      level: 'HIGH',
      value: dashboard.outbox.oldestProcessingAgeSeconds,
      threshold: this.getPositiveIntConfig('OPS_ALERT_OUTBOX_PROCESSING_AGE_SECONDS_THRESHOLD', 1800),
      message: 'Eventos do outbox em PROCESSING acima do tempo esperado.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'UNKNOWN_STALE',
      level: 'HIGH',
      value: dashboard.paymentInstructions.oldestUnknownAgeSeconds,
      threshold: config.unknownAgeSecondsThreshold,
      message: 'PaymentInstruction UNKNOWN com idade acima do limite.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'RECON_CRITICAL_OPEN',
      level: 'CRITICAL',
      value: dashboard.reconciliation.criticalOpenMismatches,
      threshold: config.reconCriticalOpenThreshold,
      message: 'Existem mismatches CRITICAL em aberto na reconciliacao.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'AUTH_FAILURE_SPIKE',
      level: 'MEDIUM',
      value: dashboard.auth.recentFailures,
      threshold: config.authFailureThreshold,
      message: 'Volume de falhas de autenticacao acima do limite esperado.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'INBOX_STALE_PROCESSING',
      level: 'HIGH',
      value: dashboard.inbox.oldestProcessingAgeSeconds,
      threshold: this.getPositiveIntConfig('OPS_ALERT_INBOX_PROCESSING_AGE_SECONDS_THRESHOLD', 1800),
      message: 'Eventos da inbox em PROCESSING acima do tempo esperado.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'DIGITAL_P2P_DISPATCH_STALE',
      level: 'HIGH',
      value: dashboard.digitalP2p.oldestDispatchedAgeSeconds,
      threshold: this.getPositiveIntConfig('OPS_ALERT_DIGITAL_P2P_DISPATCH_AGE_SECONDS_THRESHOLD', 1800),
      message: 'Escrows DIGITAL_P2P em DISPATCHED acima da janela esperada.',
    });

    this.pushAlertIfExceeded(alerts, {
      code: 'PHYSICAL_OTP_LOCKED_PRESENT',
      level: 'HIGH',
      value: dashboard.physicalOtp.lockedCount,
      threshold: this.getPositiveIntConfig('OPS_ALERT_PHYSICAL_OTP_LOCKED_THRESHOLD', 1),
      message: 'Existem escrows PHYSICAL_OTP com OTP bloqueado a requerer intervencao.',
    });

    // ── Worker heartbeat stale check ────────────────────────────────
    const essentialWorkers = [
      { name: 'outbox', envKey: 'OUTBOX_WORKER_ENABLED' },
      { name: 'inbox-retry', envKey: 'INBOX_RETRY_WORKER_ENABLED' },
      { name: 'webhook-dispatcher', envKey: 'WEBHOOK_DISPATCHER_WORKER_ENABLED' },
      { name: 'escrow-inspection-window', envKey: 'ESCROW_INSPECTION_WORKER_ENABLED' },
      { name: 'deposit-expiration', envKey: 'DEPOSIT_EXPIRATION_WORKER_ENABLED' },
    ];

    for (const workerDef of essentialWorkers) {
      const enabled = this.isWorkerEnabled(workerDef.envKey);
      if (!enabled) {
        continue;
      }

      const state = this.workerHeartbeatService.getState(workerDef.name);
      if (!state || state.lastHeartbeatAtMs === null) {
        alerts.push({
          code: `WORKER_HEARTBEAT_MISSING_${workerDef.name.toUpperCase().replace(/-/g, '_')}`,
          level: 'CRITICAL',
          message: `Worker ${workerDef.name} nunca reportou heartbeat. Pode nao estar em execucao.`,
          value: 1,
          threshold: 0,
        });
        continue;
      }

      const elapsedMs = now - state.lastHeartbeatAtMs;
      if (elapsedMs > config.workerHeartbeatTimeoutMs) {
        alerts.push({
          code: `WORKER_HEARTBEAT_STALE_${workerDef.name.toUpperCase().replace(/-/g, '_')}`,
          level: 'CRITICAL',
          message: `Worker ${workerDef.name} sem heartbeat ha ${Math.floor(elapsedMs / 1000)}s. Limite: ${Math.floor(config.workerHeartbeatTimeoutMs / 1000)}s.`,
          value: Math.floor(elapsedMs / 1000),
          threshold: Math.floor(config.workerHeartbeatTimeoutMs / 1000),
        });
      }
    }

        // ── HTTP 5xx error spike check ──────────────────────────────────
    const http5xx = this.httpErrorCounterService.getRecentCount(
      config.http5xxWindowSeconds * 1000,
      config.http5xxThreshold,
    );

    if (http5xx.count >= config.http5xxThreshold) {
      alerts.push({
        code: 'HTTP_5XX_SPIKE',
        level: 'HIGH',
        message: `Erros 5xx acima do limite: ${http5xx.count} em ${config.http5xxWindowSeconds}s. Request IDs recentes: ${http5xx.recentRequestIds.join(", ") || "N/A"}.`,
        value: http5xx.count,
        threshold: config.http5xxThreshold,
      });
    }


    return alerts;
  }

  async runAlertingCycle(): Promise<void> {
    const now = Date.now();
    const alerts = await this.evaluateAlerts();
    const currentCodes = new Set(alerts.map((alert) => alert.code));
    const reminderIntervalMs = readOperationsMonitoringConfig(this.configService).reminderSeconds * 1000;

    for (const alert of alerts) {
      const signature = `${alert.level}|${alert.value}|${alert.threshold}|${alert.message}`;
      const previousAlertState = this.activeAlerts.get(alert.code);
      let updateType: 'NOVO_ALERTA' | 'ESTADO_ALTERADO' | 'LEMBRETE' | null = null;

      if (!previousAlertState) {
        this.activeAlerts.set(alert.code, { signature, lastLoggedAtMs: now });
        updateType = 'NOVO_ALERTA';
      } else if (previousAlertState.signature !== signature) {
        this.activeAlerts.set(alert.code, { signature, lastLoggedAtMs: now });
        updateType = 'ESTADO_ALTERADO';
      } else if (now - previousAlertState.lastLoggedAtMs >= reminderIntervalMs) {
        this.activeAlerts.set(alert.code, { signature, lastLoggedAtMs: now });
        updateType = 'LEMBRETE';
      }

      if (!updateType) {
        continue;
      }

      this.logAlertByLevel(alert, updateType);
      await this.notifyExternalAlert({
        code: alert.code,
        level: alert.level,
        message: alert.message,
        updateType,
        value: alert.value,
        threshold: alert.threshold,
      });
    }

    for (const code of this.activeAlerts.keys()) {
      if (currentCodes.has(code)) {
        continue;
      }

      this.activeAlerts.delete(code);
      this.logger.log(
        buildStructuredLog({
          operation: 'ops.alert.resolve',
          status: 'RESOLVED',
          errorCode: code,
          message: 'Condicao normalizada no ciclo atual.',
        }),
      );
      await this.notifyExternalResolution(code);
    }
  }

  private pushAlertIfExceeded(
    list: OpsAlert[],
    input: {
      code: string;
      level: OpsAlertLevel;
      message: string;
      value: number;
      threshold: number;
    },
  ): void {
    if (input.value < input.threshold) {
      return;
    }

    list.push({
      code: input.code,
      level: input.level,
      message: input.message,
      value: input.value,
      threshold: input.threshold,
    });
  }

  private logAlertByLevel(
    alert: OpsAlert,
    updateType: 'NOVO_ALERTA' | 'ESTADO_ALTERADO' | 'LEMBRETE',
  ): void {
    const line = buildStructuredLog({
      operation: 'ops.alert',
      status: alert.level,
      errorCode: alert.code,
      message: `${alert.message} atualizacao=${updateType} valor=${alert.value} limite=${alert.threshold}`,
    });

    if (alert.level === 'CRITICAL' || alert.level === 'HIGH') {
      this.logger.error(line);
      return;
    }

    this.logger.warn(line);
  }

  private getPositiveIntConfig(key: string, fallback: number): number {
    const parsed = Number(this.configService.get<string>(key) ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }

    return Math.floor(parsed);
  }

  private async notifyExternalAlert(input: {
    code: string;
    level: OpsAlertLevel;
    message: string;
    updateType: 'NOVO_ALERTA' | 'ESTADO_ALTERADO' | 'LEMBRETE';
    value: number;
    threshold: number;
  }): Promise<void> {
    const webhookUrl = (this.configService.get<string>('OPS_ALERT_SLACK_WEBHOOK_URL') ?? '').trim();
    if (webhookUrl) {
      const payload = {
        text: `[${input.level}] ${input.code} (${input.updateType}) valor=${input.value} limite=${input.threshold} - ${input.message}`,
      };

      await this.safePostJson(webhookUrl, payload, 'SLACK', {
        critical: input.level === 'CRITICAL',
        operation: 'ops.alert.dispatch',
        errorCode: input.code,
      });
    }

    const pagerdutyRoutingKey = (this.configService.get<string>('OPS_ALERT_PAGERDUTY_ROUTING_KEY') ?? '').trim();
    if (pagerdutyRoutingKey) {
      const payload = {
        routing_key: pagerdutyRoutingKey,
        event_action: 'trigger',
        dedup_key: `arkhe-ops-${input.code}`,
        payload: {
          summary: `${input.code}: ${input.message}`,
          source: 'arkhe-core',
          severity: this.mapPagerDutySeverity(input.level),
          component: 'operations-monitoring',
          custom_details: {
            updateType: input.updateType,
            value: input.value,
            threshold: input.threshold,
          },
        },
      };

      await this.safePostJson('https://events.pagerduty.com/v2/enqueue', payload, 'PAGERDUTY', {
        critical: input.level === 'CRITICAL',
        operation: 'ops.alert.dispatch',
        errorCode: input.code,
      });
    }
  }

  private async notifyExternalResolution(alertCode: string): Promise<void> {
    const pagerdutyRoutingKey = (this.configService.get<string>('OPS_ALERT_PAGERDUTY_ROUTING_KEY') ?? '').trim();
    if (!pagerdutyRoutingKey) {
      return;
    }

    const payload = {
      routing_key: pagerdutyRoutingKey,
      event_action: 'resolve',
      dedup_key: `arkhe-ops-${alertCode}`,
    };

    await this.safePostJson('https://events.pagerduty.com/v2/enqueue', payload, 'PAGERDUTY', {
      critical: true,
      operation: 'ops.alert.resolve.dispatch',
      errorCode: alertCode,
    });
  }

  private async safePostJson(
    url: string,
    payload: Record<string, unknown>,
    channel: 'SLACK' | 'PAGERDUTY',
    options: {
      critical: boolean;
      operation: string;
      errorCode: string;
    },
  ): Promise<void> {
    const maxAttempts = options.critical
      ? this.getPositiveIntConfig('OPS_ALERT_DELIVERY_MAX_ATTEMPTS', 4)
      : this.getPositiveIntConfig('OPS_ALERT_DELIVERY_MAX_ATTEMPTS_NON_CRITICAL', 2);
    const baseDelayMs = this.getPositiveIntConfig('OPS_ALERT_DELIVERY_BASE_DELAY_MS', 500);
    const maxDelayMs = this.getPositiveIntConfig('OPS_ALERT_DELIVERY_MAX_DELAY_MS', 5000);

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
        });

        if (!response.ok) {
          throw new Error(`HTTP_${response.status}`);
        }

        return;
      } catch (error) {
        if (attempt >= maxAttempts) {
          this.logger.error(
            buildStructuredLog({
              operation: options.operation,
              status: 'FAILED',
              errorCode: `${options.errorCode}_${channel}_DELIVERY_FAILED`,
              message: `Falha final ao enviar alerta externo para ${channel}. tentativas=${attempt}`,
            }),
          );
          return;
        }

        const delayMs = Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
        this.logger.warn(
          buildStructuredLog({
            operation: options.operation,
            status: 'RETRYING',
            errorCode: `${options.errorCode}_${channel}_RETRY`,
            message: `Falha ao enviar alerta externo para ${channel}. tentativa=${attempt} proximaEmMs=${delayMs}`,
          }),
        );
        await this.sleep(delayMs);
      }
    }
  }

  private mapPagerDutySeverity(level: OpsAlertLevel): 'critical' | 'error' | 'warning' | 'info' {
    switch (level) {
      case 'CRITICAL':
        return 'critical';
      case 'HIGH':
        return 'error';
      case 'MEDIUM':
        return 'warning';
      case 'LOW':
      default:
        return 'info';
    }
  }

  private sleep(delayMs: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, delayMs);
    });
  }

  private isWorkerEnabled(envKey: string): boolean {
    const raw = (this.configService.get<string>(envKey) ?? 'false').trim().toLowerCase();
    return raw === 'true';
  }
}
