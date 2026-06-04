import { Global, Module } from '@nestjs/common';
import { PaymentsModule } from '../../modules/payments/payments.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { ProductionSafetyService } from './production-safety.service';

@Global()
@Module({
  imports: [PrismaModule, PaymentsModule],
  providers: [ProductionSafetyService],
  exports: [ProductionSafetyService],
})
export class ProductionSafetyModule {}
