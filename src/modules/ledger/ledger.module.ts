import { Module } from '@nestjs/common';
import { LedgerService } from './application/ledger.service';
import { LedgerRepository } from './infrastructure/ledger.repository';
import { LedgerVerificationService } from './application/ledger-verification.service';
import { LedgerIntegrityWorker } from './application/ledger-integrity.worker';

@Module({
  providers: [LedgerService, LedgerRepository, LedgerVerificationService, LedgerIntegrityWorker],
  exports: [LedgerService, LedgerRepository, LedgerVerificationService],
})
export class LedgerModule {}
