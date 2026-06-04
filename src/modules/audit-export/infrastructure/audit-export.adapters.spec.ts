import { ConfigService } from '@nestjs/config';
import { mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { KmsAuditSigningAdapter } from './signing/kms-audit-signing.adapter';
import { S3ObjectLockAuditStorageAdapter } from './storage/s3-object-lock-audit-storage.adapter';

describe('Audit export adapters', () => {
  it('KMS signing adapter deve delegar assinatura e verificacao ao secrets provider', async () => {
    const secretsProvider = {
      signDigest: jest.fn(async (_keyId: string, digest: Buffer) => Buffer.from(`signed:${digest.toString('hex')}`)),
      verifySignature: jest.fn(async () => true),
    };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'AUDIT_EXPORT_SIGNING_KEY_ID') return 'kms-key-1';
        return undefined;
      }),
    } as unknown as ConfigService;

    const adapter = new KmsAuditSigningAdapter(configService, secretsProvider as never);
    const signed = await adapter.sign({ keyId: '', payloadHash: 'abcd' });
    const verified = await adapter.verify({ keyId: '', payloadHash: 'abcd', signature: signed.signature });

    expect(secretsProvider.signDigest).toHaveBeenCalledWith('kms-key-1', Buffer.from('abcd', 'hex'));
    expect(secretsProvider.verifySignature).toHaveBeenCalledWith('kms-key-1', Buffer.from('abcd', 'hex'), Buffer.from(signed.signature, 'hex'));
    expect(verified).toBe(true);
  });

  it('S3 object lock adapter deve gravar e proteger overwrite', async () => {
    const baseDir = join(process.cwd(), '.tmp-audit-s3-test');
    await rm(baseDir, { recursive: true, force: true });

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'AUDIT_EXPORT_S3_BUCKET') return 'audit-bucket';
        if (key === 'AUDIT_EXPORT_S3_OBJECT_LOCK_MIRROR_DIR') return baseDir;
        return undefined;
      }),
    } as unknown as ConfigService;

    const adapter = new S3ObjectLockAuditStorageAdapter(configService);
    const result = await adapter.writeBatch({
      batchId: 'batch-1',
      relativePath: '2026/06/02/batch-1.jsonl',
      content: '{"hello":"world"}\n',
      checksum: 'dummy',
    });

    expect(result.storageUri).toBe('s3://audit-bucket/2026/06/02/batch-1.jsonl');
    const content = await adapter.readBatch(result.storageUri);
    expect(content).toContain('hello');

    await expect(
      adapter.writeBatch({
        batchId: 'batch-1',
        relativePath: '2026/06/02/batch-1.jsonl',
        content: '{"hello":"tampered"}\n',
        checksum: 'different',
      }),
    ).rejects.toThrow('nao pode ser sobrescrito');

    await rm(baseDir, { recursive: true, force: true });
  });
});
