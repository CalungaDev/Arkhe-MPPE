export interface AuditStorageAdapter {
  writeBatch(input: {
    batchId: string;
    relativePath: string;
    content: string;
    checksum: string;
  }): Promise<{
    storageUri: string;
    storageChecksum: string;
  }>;

  readBatch(storageUri: string): Promise<string>;
}
