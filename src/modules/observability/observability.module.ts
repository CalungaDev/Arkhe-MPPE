import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { OperationsModule } from '../operations/operations.module';
import { ObservabilityService } from './application/observability.service';
import { ObservabilityController } from './interfaces/observability.controller';
import { InternalOperationsAuthGuard } from '../../common/guards/internal-operations-auth.guard';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [PrismaModule, OperationsModule, ConfigModule],
  providers: [ObservabilityService, InternalOperationsAuthGuard],
  controllers: [ObservabilityController],
})
export class ObservabilityModule {}
