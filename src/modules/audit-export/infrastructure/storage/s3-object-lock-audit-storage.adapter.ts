import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants } from 'fs';
import { createHash } from 'crypto';
import { access, mkdir, readFile, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { DomainError } from '../../../../common/errors/domain-error';
import { AuditStorageAdapter } from './audit-storage.adapter';

@Injectable()
export class S3ObjectLockAuditStorageAdapter implements AuditStorageAdapter {
  private readonly bucketName: string;
  private readonly baseDir: string;

  constructor(private readonly configService: ConfigService) {
    this.bucketName = (this.configService.get<string>('AUDIT_EXPORT_S3_BUCKET') ?? 'audit-exports').trim();
    this.baseDir = resolve(
      this.configService.get<string>('AUDIT_EXPORT_S3_OBJECT_LOCK_MIRROR_DIR') ??
        this.configService.get<string>('AUDIT_EXPORT_BASE_DIR') ??
        join(process.cwd(), 'storage', 'audit-exports-s3-object-lock'),
    );
  }

  async writeBatch(input: {
    batchId: string;
    relativePath: string;
    content: string;
    checksum: string;
  }): Promise<{ storageUri: string; storageChecksum: string }> {
    const fullPath = join(this.baseDir, input.relativePath);
    await mkdir(dirname(fullPath), { recursive: true });

    try {
      await access(fullPath, constants.F_OK);
      const existingContent = await readFile(fullPath, 'utf8');
      const existingChecksum = createHash('sha256').update(Buffer.from(existingContent, 'utf8')).digest('hex');
      if (existingChecksum !== input.checksum) {
        throw new DomainError(
          'AUDIT_EXPORT_WORM_OVERWRITE_BLOCKED',
          'Objeto WORM ja existe com conteudo diferente e nao pode ser sobrescrito.',
        );
      }

      return {
        storageUri: this.toStorageUri(input.relativePath),
        storageChecksum: existingChecksum,
      };
    } catch (error) {
      const notFound = (error as NodeJS.ErrnoException).code === 'ENOENT';
      if (!notFound) {
        if (error instanceof DomainError) {
          throw error;
        }

        throw error;
      }
    }

    await writeFile(fullPath, input.content, { encoding: 'utf8', flag: 'wx' });
    const checksum = createHash('sha256').update(Buffer.from(input.content, 'utf8')).digest('hex');

    return {
      storageUri: this.toStorageUri(input.relativePath),
      storageChecksum: checksum,
    };
  }

  async readBatch(storageUri: string): Promise<string> {
    const relativePath = this.fromStorageUri(storageUri);
    const fullPath = join(this.baseDir, relativePath);
    const data = await readFile(fullPath);
    return data.toString('utf8');
  }

  private toStorageUri(relativePath: string): string {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return `s3://${this.bucketName}/${normalized}`;
  }

  private fromStorageUri(storageUri: string): string {
    const normalized = storageUri.trim();
    if (!normalized.startsWith('s3://')) {
      throw new DomainError('AUDIT_EXPORT_STORAGE_URI_INVALIDA', 'URI de storage WORM invalida.');
    }

    const withoutScheme = normalized.slice('s3://'.length);
    const bucketSeparator = withoutScheme.indexOf('/');
    if (bucketSeparator < 0) {
      throw new DomainError('AUDIT_EXPORT_STORAGE_URI_INVALIDA', 'URI de storage WORM invalida.');
    }

    const bucket = withoutScheme.slice(0, bucketSeparator);
    if (bucket !== this.bucketName) {
      throw new DomainError(
        'AUDIT_EXPORT_STORAGE_BUCKET_INVALIDO',
        'Bucket de audit export nao corresponde a configuracao ativa.',
      );
    }

    return withoutScheme.slice(bucketSeparator + 1);
  }
}
