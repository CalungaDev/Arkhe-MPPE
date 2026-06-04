import { Module } from '@nestjs/common';
import { LedgerService } from './application/ledger.service';
import { LedgerRepository } from './infrastructure/ledger.repository';

@Module({
  providers: [LedgerService, LedgerRepository],
  exports: [LedgerService, LedgerRepository],
})
export class LedgerModule {}
