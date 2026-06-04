import { AuditAction, AuditActorType, AuditLog } from '@prisma/client';
import { createHash } from 'crypto';
import { AuditExportService } from './audit-export.service';

function buildAuditLog(id: string, createdAt: Date): AuditLog {
  return {
    id,
    partnerId: 'partner-1',
    transactionId: null,
    action: AuditAction.STATUS_CHANGED,
    fromStatus: null,
    toStatus: null,
    actorType: AuditActorType.SYSTEM,
    actorId: 'system',
    reason: null,
    ipAddress: null,
    userAgent: null,
    requestId: null,
    previousHash: null,
    currentHash: `hash-${id}`,
    metadata: null,
    createdAt,
  };
}

describe('AuditExportService', () => {
  it('batch hash deve mudar se o arquivo for alterado na verificacao', async () => {
    const logs = [buildAuditLog('log-1', new Date('2026-04-26T10:00:00.000Z'))];
    const storage = new Map<string, Buffer>();
    let createdBatch: Record<string, unknown> | null = null;

    const repository = {
      findLastBatch: jest.fn(async () => null),
      fetchLogsForNextBatch: jest.fn(async () => logs),
      createBatch: jest.fn(async (data: Record<string, unknown>) => {
        createdBatch = data;
        return data;
      }),
      findBatchById: jest.fn(async (id: string) => ({ ...(createdBatch as Record<string, unknown>), id })),
      fetchLogsForBatchWindow: jest.fn(async () => logs),
      markVerified: jest.fn(async () => ({})),
      listBatches: jest.fn(async () => []),
    };

    const storageAdapter = {
      writeBatch: jest.fn(async ({ relativePath, content }: { relativePath: string; content: string }) => {
        const uri = `C:/tmp/${relativePath}`;
        storage.set(uri, Buffer.from(content, 'utf8'));
        return {
          storageUri: uri,
          storageChecksum: createHash('sha256').update(Buffer.from(content, 'utf8')).digest('hex'),
        };
      }),
      readBatch: jest.fn(async (storageUri: string) => (storage.get(storageUri) ?? Buffer.alloc(0)).toString('utf8')),
    };

    const signingAdapter = {
      defaultSigningKeyId: 'local-dev-key',
      sign: jest.fn(async ({ keyId, payloadHash }: { keyId: string; payloadHash: string }) => ({
        signature: `sig:${payloadHash}`,
        signingKeyId: keyId,
      })),
      verify: jest.fn(
        async ({ payloadHash, signature }: { payloadHash: string; signature: string }) =>
          signature === `sig:${payloadHash}`,
      ),
    };

    const service = new AuditExportService(repository as never, storageAdapter as never, signingAdapter as never);

    const created = await service.runExport();
    const originalFile = storage.get(created.storageUri);
    storage.set(created.storageUri, Buffer.from(`${originalFile?.toString('utf8')}tampered`, 'utf8'));

    const verification = await service.verifyBatch(created.id);
    expect(verification.valid).toBe(false);
    expect(verification.reasons).toContain('CHECKSUM_ARQUIVO_DIVERGENTE');
  });

  it('previousBatchHash deve ser preservado entre lotes sequenciais', async () => {
    const firstLogs = [buildAuditLog('log-a', new Date('2026-04-26T10:00:00.000Z'))];
    const secondLogs = [buildAuditLog('log-b', new Date('2026-04-26T11:00:00.000Z'))];

    let lastBatch: Record<string, unknown> | null = null;

    const repository = {
      findLastBatch: jest.fn(async () => lastBatch),
      fetchLogsForNextBatch: jest
        .fn()
        .mockResolvedValueOnce(firstLogs)
        .mockResolvedValueOnce(secondLogs),
      createBatch: jest.fn(async (data: Record<string, unknown>) => {
        lastBatch = data;
        return data;
      }),
      findBatchById: jest.fn(),
      fetchLogsForBatchWindow: jest.fn(),
      markVerified: jest.fn(),
      listBatches: jest.fn(),
    };

    const storageAdapter = {
      writeBatch: jest.fn(async ({ relativePath, content }: { relativePath: string; content: string }) => ({
        storageUri: `C:/tmp/${relativePath}`,
        storageChecksum: createHash('sha256').update(Buffer.from(content, 'utf8')).digest('hex'),
      })),
      readBatch: jest.fn(),
    };

    const signingAdapter = {
      defaultSigningKeyId: 'local-dev-key',
      sign: jest.fn(async ({ keyId, payloadHash }: { keyId: string; payloadHash: string }) => ({
        signature: `sig:${payloadHash}`,
        signingKeyId: keyId,
      })),
      verify: jest.fn(),
    };

    const service = new AuditExportService(repository as never, storageAdapter as never, signingAdapter as never);

    const first = await service.runExport();
    const second = await service.runExport();

    expect(first.batchHash).toBeTruthy();
    expect(second.previousBatchHash).toBe(first.batchHash);
  });

  it('verify deve falhar quando assinatura do lote for adulterada', async () => {
    const logs = [buildAuditLog('log-1', new Date('2026-04-26T12:00:00.000Z'))];
    const storage = new Map<string, Buffer>();

    let savedBatch: Record<string, unknown> | null = null;

    const repository = {
      findLastBatch: jest.fn(async () => null),
      fetchLogsForNextBatch: jest.fn(async () => logs),
      createBatch: jest.fn(async (data: Record<string, unknown>) => {
        savedBatch = data;
        return data;
      }),
      findBatchById: jest.fn(async (id: string) => ({
        ...(savedBatch as Record<string, unknown>),
        id,
        signature: 'deadbeef',
      })),
      fetchLogsForBatchWindow: jest.fn(async () => logs),
      markVerified: jest.fn(async () => ({})),
      listBatches: jest.fn(async () => []),
    };

    const storageAdapter = {
      writeBatch: jest.fn(async ({ relativePath, content }: { relativePath: string; content: string }) => {
        const uri = `C:/tmp/${relativePath}`;
        storage.set(uri, Buffer.from(content, 'utf8'));
        return {
          storageUri: uri,
          storageChecksum: createHash('sha256').update(Buffer.from(content, 'utf8')).digest('hex'),
        };
      }),
      readBatch: jest.fn(async (storageUri: string) => (storage.get(storageUri) ?? Buffer.alloc(0)).toString('utf8')),
    };

    const signingAdapter = {
      defaultSigningKeyId: 'local-dev-key',
      sign: jest.fn(async ({ keyId, payloadHash }: { keyId: string; payloadHash: string }) => ({
        signature: `sig:${payloadHash}`,
        signingKeyId: keyId,
      })),
      verify: jest.fn(
        async ({ payloadHash, signature }: { payloadHash: string; signature: string }) =>
          signature === `sig:${payloadHash}`,
      ),
    };

    const service = new AuditExportService(repository as never, storageAdapter as never, signingAdapter as never);
    const created = await service.runExport();

    const verification = await service.verifyBatch(created.id);
    expect(verification.valid).toBe(false);
    expect(verification.reasons).toContain('ASSINATURA_INVALIDA');
  });
});
