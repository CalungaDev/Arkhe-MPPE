import { ConfigService } from '@nestjs/config';

function getPositiveIntConfig(configService: ConfigService, key: string, fallback: number): number {
  const raw = Number(configService.get<string>(key) ?? String(fallback));
  if (!Number.isFinite(raw) || raw <= 0) {
    return fallback;
  }

  return Math.floor(raw);
}

function getIntervalMsConfig(configService: ConfigService, key: string, fallback: number): number {
  const parsed = Number(configService.get<string>(key) ?? String(fallback));
  if (!Number.isFinite(parsed) || parsed < 1000) {
    return fallback;
  }

  return Math.floor(parsed);
}

function getBooleanConfig(configService: ConfigService, key: string, fallback: boolean): boolean {
  const raw = (configService.get<string>(key) ?? String(fallback)).trim().toLowerCase();
  return raw === 'true';
}

export function readOutboxWorkerConfig(configService: ConfigService): { enabled: boolean; intervalMs: number; workerId?: string } {
  return {
    enabled: getBooleanConfig(configService, 'OUTBOX_WORKER_ENABLED', true),
    intervalMs: getIntervalMsConfig(configService, 'OUTBOX_WORKER_INTERVAL_MS', 5000),
    workerId: configService.get<string>('OUTBOX_WORKER_ID'),
  };
}

export function readInboxRetryWorkerConfig(
  configService: ConfigService,
): { enabled: boolean; intervalMs: number; workerId?: string } {
  return {
    enabled: getBooleanConfig(configService, 'INBOX_RETRY_WORKER_ENABLED', true),
    intervalMs: getIntervalMsConfig(configService, 'INBOX_RETRY_WORKER_INTERVAL_MS', 5000),
    workerId: configService.get<string>('INBOX_RETRY_WORKER_ID'),
  };
}

export function readWebhookDispatcherWorkerConfig(
  configService: ConfigService,
): { enabled: boolean; intervalMs: number; workerId?: string } {
  const outboxEnabled = getBooleanConfig(configService, 'OUTBOX_WORKER_ENABLED', true);
  const outboxIntervalMs = getIntervalMsConfig(configService, 'OUTBOX_WORKER_INTERVAL_MS', 5000);

  return {
    enabled: getBooleanConfig(configService, 'WEBHOOK_DISPATCHER_WORKER_ENABLED', outboxEnabled),
    intervalMs: getIntervalMsConfig(configService, 'WEBHOOK_DISPATCHER_WORKER_INTERVAL_MS', outboxIntervalMs),
    workerId: configService.get<string>('WEBHOOK_DISPATCHER_WORKER_ID'),
  };
}

export function readOutboxServiceConfig(configService: ConfigService): {
  batchSize: number;
  leaseSeconds: number;
  retryBaseSeconds: number;
  retryMaxSeconds: number;
  concurrency: number;
} {
  return {
    batchSize: getPositiveIntConfig(configService, 'OUTBOX_WORKER_BATCH_SIZE', 50),
    leaseSeconds: getPositiveIntConfig(configService, 'OUTBOX_LEASE_SECONDS', 60),
    retryBaseSeconds: getPositiveIntConfig(configService, 'OUTBOX_RETRY_BASE_SECONDS', 30),
    retryMaxSeconds: getPositiveIntConfig(configService, 'OUTBOX_RETRY_MAX_SECONDS', 60 * 30),
    concurrency: getPositiveIntConfig(configService, 'OUTBOX_WORKER_CONCURRENCY', 5),
  };
}

export function readInboxServiceConfig(configService: ConfigService): {
  batchSize: number;
  leaseSeconds: number;
  retryBaseSeconds: number;
  retryMaxSeconds: number;
  concurrency: number;
} {
  return {
    batchSize: getPositiveIntConfig(configService, 'INBOX_RETRY_BATCH_SIZE', 50),
    leaseSeconds: getPositiveIntConfig(configService, 'INBOX_RETRY_LEASE_SECONDS', 60),
    retryBaseSeconds: getPositiveIntConfig(configService, 'INBOX_RETRY_BASE_SECONDS', 30),
    retryMaxSeconds: getPositiveIntConfig(configService, 'INBOX_RETRY_MAX_SECONDS', 60 * 30),
    concurrency: getPositiveIntConfig(configService, 'INBOX_RETRY_CONCURRENCY', 3),
  };
}
