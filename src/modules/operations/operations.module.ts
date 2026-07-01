import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InternalOperationsAuthGuard } from '../../common/guards/internal-operations-auth.guard';
import { OperationsMonitoringService } from './application/operations-monitoring.service';
import { OperationsMonitoringWorker } from './application/operations-monitoring.worker';
// Reativar quando: admin dashboard disponivel para painel de operacoes
// import { OperationsAdminController } from './interfaces/operations-admin.controller';

@Module({
  imports: [AuthModule],
  providers: [OperationsMonitoringService, OperationsMonitoringWorker, InternalOperationsAuthGuard],
  controllers: [
    // Reativar quando: admin dashboard disponivel para painel de operacoes
    // OperationsAdminController,
  ],
  exports: [OperationsMonitoringService],
})
export class OperationsModule {}
