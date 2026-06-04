export type AuditExportRunResult = {
  id: string;
  storageUri: string;
  recordCount: number;
  batchHash: string;
  previousBatchHash: string | null;
};

export type AuditExportVerificationResult = {
  valid: boolean;
  reasons: string[];
};
