import { ConfigService } from '@nestjs/config';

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

export function readReconciliationWorkerConfig(configService: ConfigService): { enabled: boolean } {
  return {
    enabled: getBooleanConfig(configService, 'RECONCILIATION_WORKER_ENABLED', true),
  };
}

export function readReconciliationServiceConfig(
  configService: ConfigService,
): { unknownMinAgeSeconds: number; unknownBatchSize: number; unknownLeaseSeconds: number } {
  return {
    unknownMinAgeSeconds: getPositiveIntConfig(configService, 'RECONCILIATION_UNKNOWN_MIN_AGE_SECONDS', 300),
    unknownLeaseSeconds: getPositiveIntConfig(configService, 'RECONCILIATION_UNKNOWN_LEASE_SECONDS', 300),
    unknownBatchSize: getPositiveIntConfig(configService, 'RECONCILIATION_UNKNOWN_BATCH_SIZE', 100),
  };
}
