import { ReconciliationMismatchType, ReconciliationSeverity } from '@prisma/client';

export type ReconciliationRunSummary = {
  id: string;
  partnerId: string;
  providerCode: string;
  businessDate: Date;
};

export type ReconciliationMismatchInput = {
  partnerId: string;
  runId: string;
  transactionId?: string;
  paymentInstructionId?: string;
  providerCode: string;
  providerReference?: string;
  mismatchType: ReconciliationMismatchType;
  severity: ReconciliationSeverity;
  arkheAmountMinor?: bigint;
  providerAmountMinor?: bigint;
  currency?: string;
  arkheStatus?: string;
  providerStatus?: string;
  details?: Record<string, unknown>;
};
