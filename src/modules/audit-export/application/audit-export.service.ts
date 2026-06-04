import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditLog } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { DomainError } from '../../../common/errors/domain-error';
import { AUDIT_SIGNING_ADAPTER_TOKEN, AUDIT_STORAGE_ADAPTER_TOKEN } from '../audit-export.tokens';
import { AuditExportRepository } from '../infrastructure/audit-export.repository';
import { AuditSigningAdapter } from '../infrastructure/signing/audit-signing.adapter';
import { AuditStorageAdapter } from '../infrastructure/storage/audit-storage.adapter';
import { AuditExportRunResult, AuditExportVerificationResult } from '../domain/audit-export.types';

@Injectable()
export class AuditExportService {
  private readonly logger = new Logger(AuditExportService.name);

  constructor(
    private readonly auditExportRepository: AuditExportRepository,
    @Inject(AUDIT_STORAGE_ADAPTER_TOKEN)
    private readonly auditStorageAdapter: AuditStorageAdapter,
    @Inject(AUDIT_SIGNING_ADAPTER_TOKEN)
    private readonly auditSigningAdapter: AuditSigningAdapter,
  ) {}

  async runExport(input?: { take?: number }): Promise<AuditExportRunResult> {
    const take = Math.min(Math.max(input?.take ?? 1000, 1), 5000);
    const lastBatch = await this.auditExportRepository.findLastBatch();

    const logs = await this.auditExportRepository.fetchLogsForNextBatch({
      fromCreatedAt: lastBatch?.toCreatedAt,
      take,
    });

    if (!logs.length) {
      throw new DomainError('AUDIT_EXPORT_EMPTY', 'Nao existem logs de auditoria novos para exportacao.');
    }

    const batchId = randomUUID();
    const jsonlContent = this.buildJsonl(logs);
    const jsonlChecksum = createHash('sha256').update(Buffer.from(jsonlContent, 'utf8')).digest('hex');
    const exportDate = new Date();
    const relativePath = this.buildRelativePath(exportDate, batchId);

    const storage = await this.auditStorageAdapter.writeBatch({
      batchId,
      relativePath,
      content: jsonlContent,
      checksum: jsonlChecksum,
    });

    const previousBatchHash = lastBatch?.batchHash ?? null;
    const batchHash = this.computeBatchHash({
      previousBatchHash,
      storageChecksum: storage.storageChecksum,
      fromAuditLogId: logs[0].id,
      toAuditLogId: logs[logs.length - 1].id,
      recordCount: logs.length,
    });

    const signing = await this.auditSigningAdapter.sign({
      keyId: this.auditSigningAdapter.defaultSigningKeyId,
      payloadHash: batchHash,
    });

    const saved = await this.auditExportRepository.createBatch({
      id: batchId,
      fromAuditLogId: logs[0].id,
      toAuditLogId: logs[logs.length - 1].id,
      fromCreatedAt: logs[0].createdAt,
      toCreatedAt: logs[logs.length - 1].createdAt,
      recordCount: logs.length,
      batchHash,
      previousBatchHash,
      signingKeyId: signing.signingKeyId,
      signature: signing.signature,
      storageUri: storage.storageUri,
      storageChecksum: storage.storageChecksum,
    });

    this.logger.log(
      `Audit export concluido. batchId=${saved.id} recordCount=${saved.recordCount} batchHash=${saved.batchHash} previousBatchHash=${saved.previousBatchHash ?? 'GENESIS'} storageUri=${saved.storageUri}`,
    );

    return {
      id: saved.id,
      storageUri: saved.storageUri,
      recordCount: saved.recordCount,
      batchHash: saved.batchHash,
      previousBatchHash: saved.previousBatchHash,
    };
  }

  listBatches(take = 100) {
    return this.auditExportRepository.listBatches(Math.min(Math.max(take, 1), 500));
  }

  async getBatch(id: string) {
    const batch = await this.auditExportRepository.findBatchById(id);
    if (!batch) {
      throw new DomainError('AUDIT_EXPORT_BATCH_NOT_FOUND', 'Lote de exportacao de auditoria nao encontrado.');
    }

    return batch;
  }

  async verifyBatch(id: string): Promise<AuditExportVerificationResult> {
    const batch = await this.getBatch(id);
    const reasons: string[] = [];

    const fileContent = await this.auditStorageAdapter.readBatch(batch.storageUri);
    const fileChecksum = createHash('sha256').update(Buffer.from(fileContent, 'utf8')).digest('hex');

    if (fileChecksum !== batch.storageChecksum) {
      reasons.push('CHECKSUM_ARQUIVO_DIVERGENTE');
    }

    const logs = await this.auditExportRepository.fetchLogsForBatchWindow({
      fromCreatedAt: batch.fromCreatedAt,
      toCreatedAt: batch.toCreatedAt,
      recordCount: batch.recordCount,
    });

    if (logs.length !== batch.recordCount) {
      reasons.push('QUANTIDADE_LOGS_DIVERGENTE');
    }

    if (logs.length > 0) {
      const rebuiltJsonl = this.buildJsonl(logs);
      const rebuiltChecksum = createHash('sha256').update(Buffer.from(rebuiltJsonl, 'utf8')).digest('hex');
      if (rebuiltChecksum !== batch.storageChecksum) {
        reasons.push('CHECKSUM_LOGS_DIVERGENTE');
      }

      const recomputedBatchHash = this.computeBatchHash({
        previousBatchHash: batch.previousBatchHash,
        storageChecksum: rebuiltChecksum,
        fromAuditLogId: logs[0].id,
        toAuditLogId: logs[logs.length - 1].id,
        recordCount: logs.length,
      });

      if (recomputedBatchHash !== batch.batchHash) {
        reasons.push('BATCH_HASH_DIVERGENTE');
      }

      const signatureValid = await this.auditSigningAdapter.verify({
        keyId: batch.signingKeyId,
        payloadHash: batch.batchHash,
        signature: batch.signature,
      });

      if (!signatureValid) {
        reasons.push('ASSINATURA_INVALIDA');
      }
    }

    const valid = reasons.length === 0;
    if (valid) {
      await this.auditExportRepository.markVerified(batch.id);
    }

    this.logger.log(
      `Audit export verificado. batchId=${batch.id} valido=${valid} motivos=${reasons.join(',') || 'none'}`,
    );

    return { valid, reasons };
  }

  private buildRelativePath(date: Date, batchId: string): string {
    const yyyy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');

    return `${yyyy}/${mm}/${dd}/${batchId}.jsonl`;
  }

  private buildJsonl(logs: AuditLog[]): string {
    const lines = logs.map((log) => JSON.stringify(this.toSerializableAuditLog(log)));
    return `${lines.join('\n')}\n`;
  }

  private toSerializableAuditLog(log: AuditLog): Record<string, unknown> {
    return {
      id: log.id,
      partnerId: log.partnerId,
      transactionId: log.transactionId,
      action: log.action,
      fromStatus: log.fromStatus,
      toStatus: log.toStatus,
      actorType: log.actorType,
      actorId: log.actorId,
      reason: log.reason,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      requestId: log.requestId,
      previousHash: log.previousHash,
      currentHash: log.currentHash,
      metadata: log.metadata,
      createdAt: log.createdAt.toISOString(),
    };
  }

  private computeBatchHash(input: {
    previousBatchHash: string | null;
    storageChecksum: string;
    fromAuditLogId: string;
    toAuditLogId: string;
    recordCount: number;
  }): string {
    const payload = [
      input.previousBatchHash ?? 'GENESIS',
      input.storageChecksum,
      input.fromAuditLogId,
      input.toAuditLogId,
      String(input.recordCount),
    ].join('|');

    return createHash('sha256').update(payload).digest('hex');
  }
}
