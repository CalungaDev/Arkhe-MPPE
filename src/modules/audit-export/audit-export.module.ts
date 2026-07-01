import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { InternalOperationsAuthGuard } from '../../common/guards/internal-operations-auth.guard';
import { AuditExportService } from './application/audit-export.service';
import { AuditExportWorker } from './application/audit-export.worker';
import { AUDIT_SIGNING_ADAPTER_TOKEN, AUDIT_STORAGE_ADAPTER_TOKEN } from './audit-export.tokens';
import { AuditExportRepository } from './infrastructure/audit-export.repository';
import { KmsAuditSigningAdapter } from './infrastructure/signing/kms-audit-signing.adapter';
import { LocalAuditSigningAdapter } from './infrastructure/signing/local-audit-signing.adapter';
import { SecretsAuditSigningAdapter } from './infrastructure/signing/secrets-audit-signing.adapter';
import { LocalAuditStorageAdapter } from './infrastructure/storage/local-audit-storage.adapter';
import { S3ObjectLockAuditStorageAdapter } from './infrastructure/storage/s3-object-lock-audit-storage.adapter';
import { WormLocalAuditStorageAdapter } from './infrastructure/storage/worm-local-audit-storage.adapter';
// Reativar quando: admin dashboard disponivel para gestao de exportacao de auditoria
// import { AuditExportAdminController } from './interfaces/audit-export-admin.controller';

export function assertAuditExportProductionSafety(input: {
  nodeEnv: string;
  storageMode: string;
  signingMode: string;
  allowLocalSigning?: boolean;
}): void {
  const isProduction = input.nodeEnv.trim().toLowerCase() === 'production';
  if (!isProduction) {
    return;
  }

  const normalizedStorageMode = input.storageMode.trim().toLowerCase();
  const normalizedSigningMode = input.signingMode.trim().toLowerCase();
  const wormStorageModes = new Set(['worm-local', 'worm', 's3_object_lock']);
  const localStorage = normalizedStorageMode === 'local';
  const localSigning = normalizedSigningMode === 'local';
  if (localStorage || (localSigning && !input.allowLocalSigning)) {
    throw new Error('Audit export in production requires immutable storage and external signing provider.');
  }

  if (!wormStorageModes.has(normalizedStorageMode)) {
    throw new Error('Audit export in production requires WORM-capable storage mode.');
  }
}

@Module({
  imports: [AuthModule, ConfigModule],
  providers: [
    AuditExportRepository,
    AuditExportService,
    AuditExportWorker,
    InternalOperationsAuthGuard,
    LocalAuditStorageAdapter,
    WormLocalAuditStorageAdapter,
    S3ObjectLockAuditStorageAdapter,
    LocalAuditSigningAdapter,
    SecretsAuditSigningAdapter,
    KmsAuditSigningAdapter,
    {
      provide: AUDIT_STORAGE_ADAPTER_TOKEN,
      inject: [ConfigService, LocalAuditStorageAdapter, WormLocalAuditStorageAdapter, S3ObjectLockAuditStorageAdapter],
      useFactory: (
        configService: ConfigService,
        localAdapter: LocalAuditStorageAdapter,
        wormAdapter: WormLocalAuditStorageAdapter,
        s3ObjectLockAdapter: S3ObjectLockAuditStorageAdapter,
      ) => {
        const mode = (
          configService.get<string>('AUDIT_EXPORT_STORAGE') ??
          configService.get<string>('AUDIT_EXPORT_STORAGE_MODE') ??
          'local'
        )
          .trim()
          .toLowerCase();
        const signingMode = (
          configService.get<string>('AUDIT_SIGNING_PROVIDER') ??
          configService.get<string>('AUDIT_EXPORT_SIGNING_MODE') ??
          'local'
        )
          .trim()
          .toLowerCase();
        assertAuditExportProductionSafety({
          nodeEnv: configService.get<string>('NODE_ENV') ?? 'development',
          storageMode: mode,
          signingMode,
          allowLocalSigning:
            (configService.get<string>('ALLOW_LOCAL_AUDIT_SIGNING_IN_PRODUCTION') ?? 'false')
              .trim()
              .toLowerCase() === 'true',
        });

        if (mode === 'worm-local' || mode === 'worm') {
          return wormAdapter;
        }
        if (mode === 's3_object_lock') {
          return s3ObjectLockAdapter;
        }
        if (mode !== 'local') {
          throw new Error(`Modo de storage de auditoria nao suportado: ${mode}`);
        }

        return localAdapter;
      },
    },
    {
      provide: AUDIT_SIGNING_ADAPTER_TOKEN,
      inject: [ConfigService, LocalAuditSigningAdapter, SecretsAuditSigningAdapter, KmsAuditSigningAdapter],
      useFactory: (
        configService: ConfigService,
        localAdapter: LocalAuditSigningAdapter,
        secretsAdapter: SecretsAuditSigningAdapter,
        kmsAdapter: KmsAuditSigningAdapter,
      ) => {
        const mode = (
          configService.get<string>('AUDIT_SIGNING_PROVIDER') ??
          configService.get<string>('AUDIT_EXPORT_SIGNING_MODE') ??
          'local'
        )
          .trim()
          .toLowerCase();
        const storageMode = (
          configService.get<string>('AUDIT_EXPORT_STORAGE') ??
          configService.get<string>('AUDIT_EXPORT_STORAGE_MODE') ??
          'local'
        )
          .trim()
          .toLowerCase();
        assertAuditExportProductionSafety({
          nodeEnv: configService.get<string>('NODE_ENV') ?? 'development',
          storageMode,
          signingMode: mode,
          allowLocalSigning:
            (configService.get<string>('ALLOW_LOCAL_AUDIT_SIGNING_IN_PRODUCTION') ?? 'false')
              .trim()
              .toLowerCase() === 'true',
        });

        if (mode === 'kms') {
          return kmsAdapter;
        }
        if (mode === 'secrets' || mode === 'hsm') {
          return secretsAdapter;
        }
        if (mode !== 'local') {
          throw new Error(`Modo de assinatura de auditoria nao suportado: ${mode}`);
        }

        return localAdapter;
      },
    },
  ],
  controllers: [
    // Reativar quando: admin dashboard disponivel para gestao de exportacao de auditoria
    // AuditExportAdminController,
  ],
  exports: [AuditExportService],
})
export class AuditExportModule {}
