import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PaymentsModule } from '../payments/payments.module';
import { PartnersService } from './application/partners.service';
import { PartnersRepository } from './infrastructure/partners.repository';
import { PartnersController } from './interfaces/partners.controller';

@Module({
  imports: [AuthModule, PaymentsModule],
  controllers: [PartnersController],
  providers: [PartnersService, PartnersRepository],
  exports: [PartnersService, PartnersRepository],
})
export class PartnersModule {}
