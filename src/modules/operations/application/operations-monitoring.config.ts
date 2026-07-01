import { ConfigService } from '@nestjs/config';

const OPS_DEFAULTS = {
  workerEnabled: true,
  outboxBacklogThreshold: 1000,
  outboxDeadLetterThreshold: 1,
  unknownAgeSecondsThreshold: 900,
  reconCriticalOpenThreshold: 1,
  authFailureThreshold: 20,
  authFailureWindowSeconds: 300,
  reminderSeconds: 1800,
  workerHeartbeatTimeoutMs: 300000,
  http5xxThreshold: 5,
  http5xxWindowSeconds: 300,
} as const;

function getPositiveIntConfig(configService: ConfigService, key: string, fallback: number): number {
  const parsed = Number(configService.get<string>(key) ?? String(fallback));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return Math.floor(parsed);
}

function getBooleanConfig(configService: ConfigService, key: string, fallback: boolean): boolean {
  const raw = (configService.get<string>(key) ?? String(fallback)).trim().toLowerCase();
  return raw === 'true';
}

export type OperationsMonitoringConfig = {
  workerEnabled: boolean;
  outboxBacklogThreshold: number;
  outboxDeadLetterThreshold: number;
  unknownAgeSecondsThreshold: number;
  reconCriticalOpenThreshold: number;
  authFailureThreshold: number;
  authFailureWindowSeconds: number;
  reminderSeconds: number;
  workerHeartbeatTimeoutMs: number;
  http5xxThreshold: number;
  http5xxWindowSeconds: number;
};

export function readOperationsMonitoringConfig(configService: ConfigService): OperationsMonitoringConfig {
  return {
    workerEnabled: getBooleanConfig(configService, 'OPS_ALERT_WORKER_ENABLED', OPS_DEFAULTS.workerEnabled),
    outboxBacklogThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_OUTBOX_BACKLOG_THRESHOLD',
      OPS_DEFAULTS.outboxBacklogThreshold,
    ),
    outboxDeadLetterThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_OUTBOX_DEAD_LETTER_THRESHOLD',
      OPS_DEFAULTS.outboxDeadLetterThreshold,
    ),
    unknownAgeSecondsThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_UNKNOWN_AGE_SECONDS_THRESHOLD',
      OPS_DEFAULTS.unknownAgeSecondsThreshold,
    ),
    reconCriticalOpenThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_RECON_CRITICAL_OPEN_THRESHOLD',
      OPS_DEFAULTS.reconCriticalOpenThreshold,
    ),
    authFailureThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_AUTH_FAILURE_THRESHOLD',
      OPS_DEFAULTS.authFailureThreshold,
    ),
    authFailureWindowSeconds: getPositiveIntConfig(
      configService,
      'OPS_AUTH_FAILURE_WINDOW_SECONDS',
      OPS_DEFAULTS.authFailureWindowSeconds,
    ),
    reminderSeconds: getPositiveIntConfig(configService, 'OPS_ALERT_REMINDER_SECONDS', OPS_DEFAULTS.reminderSeconds),
    workerHeartbeatTimeoutMs: getPositiveIntConfig(
      configService,
      'OPS_ALERT_WORKER_HEARTBEAT_TIMEOUT_MS',
      OPS_DEFAULTS.workerHeartbeatTimeoutMs,
    ),
    http5xxThreshold: getPositiveIntConfig(
      configService,
      'OPS_ALERT_HTTP_5XX_THRESHOLD',
      OPS_DEFAULTS.http5xxThreshold,
    ),
    http5xxWindowSeconds: getPositiveIntConfig(
      configService,
      'OPS_ALERT_HTTP_5XX_WINDOW_SECONDS',
      OPS_DEFAULTS.http5xxWindowSeconds,
    ),
  };
}
