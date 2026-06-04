import { Module } from '@nestjs/common';
import { PaymentInstructionService } from './application/payment-instruction.service';
import { PaymentInstructionRepository } from './infrastructure/payment-instruction.repository';

@Module({
  providers: [PaymentInstructionService, PaymentInstructionRepository],
  exports: [PaymentInstructionService, PaymentInstructionRepository],
})
export class PaymentInstructionModule {}
