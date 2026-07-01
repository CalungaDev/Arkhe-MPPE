import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';

import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { PartnersModule } from './modules/partners/partners.module';
import { EscrowModule } from './modules/escrow/escrow.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { AuditModule } from './modules/audit/audit.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module';
import { AuditExportModule } from './modules/audit-export/audit-export.module';
import { OperationsModule } from './modules/operations/operations.module';
import { ObservabilityModule } from './modules/observability/observability.module';
import { ObservabilityCoreModule } from './common/observability/observability-core.module';

import { SecretsModule } from './common/secrets/secrets.module';
import { ProductionSafetyModule } from './common/safety/production-safety.module';
import { GracefulShutdownModule } from './common/graceful-shutdown/graceful-shutdown.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const host = configService.get<string>('REDIS_HOST') ?? 'localhost';
        const port = Number(configService.get<string>('REDIS_PORT') ?? '6379');
        const db = Number(configService.get<string>('REDIS_DB') ?? '0');
        const username = configService.get<string>('REDIS_USERNAME');
        const password = configService.get<string>('REDIS_PASSWORD');

        const limit = Number(
          configService.get<string>('PARTNER_RATE_LIMIT_MAX_REQUESTS') ?? '100',
        );

        const ttl = Number(
          configService.get<string>('PARTNER_RATE_LIMIT_WINDOW_MS') ?? '60000',
        );

        const authSegment = username
          ? `${encodeURIComponent(username)}:${encodeURIComponent(password ?? '')}@`
          : password
            ? `:${encodeURIComponent(password)}@`
            : '';

        const redisUrl = `redis://${authSegment}${host}:${port}/${db}`;

        return {
          throttlers: [
            {
              limit,
              ttl,
            },
          ],
          storage: new ThrottlerStorageRedisService(redisUrl),
        };
      },
    }),

    ScheduleModule.forRoot(),

    PrismaModule,
    SecretsModule,
    ObservabilityCoreModule,
    GracefulShutdownModule,

    /**
     * Must be loaded early so unsafe production configuration fails at startup
     * before exposing HTTP controllers, workers, sandbox tools or PSP flows.
     */
    ProductionSafetyModule,

    /**
     * ── Admin controllers adormecidos (Sprint 2) ──
     *
     * Os seguintes controllers estao comentados dentro dos seus modulos:
     *   EscrowModule:        EscrowPolicyController (EscrowAdminController ativo: resolve-dispute, reset-otp-lock, verify-ledger-chain)
     *   WebhooksModule:      OutboxAdminController, InboxAdminController, SandboxPspAdminController
     *   ReconciliationModule: ReconciliationAdminController
     *   AuditExportModule:   AuditExportAdminController
     *   OperationsModule:    OperationsAdminController (exceto metricas/health via Observability)
     *
     * Workers, servicos e providers dos modulos continuam ativos.
     * Reativar cada controller quando o admin dashboard estiver disponivel.
     */
    AuthModule,
    PartnersModule,
    EscrowModule,
    WebhooksModule,
    AuditModule,
    LedgerModule,
    PaymentsModule,
    ReconciliationModule,
    AuditExportModule,
    OperationsModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
