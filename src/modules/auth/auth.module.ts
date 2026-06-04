import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AdminAuthController } from './interfaces/admin-auth.controller';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import { ApiKeyService } from './services/api-key.service';
import { AdminSessionService } from './services/admin-session.service';
import { PartnerAuthGuard } from './guards/partner-auth.guard';
import { PartnerPreAuthThrottlerGuard } from './guards/partner-preauth-throttler.guard';
import { PartnerThrottlerGuard } from './guards/partner-throttler.guard';

@Module({
  imports: [AuditModule],
  controllers: [AdminAuthController],
  providers: [
    ApiKeyService,
    AdminSessionService,
    AdminAuthGuard,
    PartnerAuthGuard,
    PartnerPreAuthThrottlerGuard,
    PartnerThrottlerGuard,
  ],
  exports: [
    ApiKeyService,
    AdminSessionService,
    AdminAuthGuard,
    PartnerAuthGuard,
    PartnerPreAuthThrottlerGuard,
    PartnerThrottlerGuard,
  ],
})
export class AuthModule {}
