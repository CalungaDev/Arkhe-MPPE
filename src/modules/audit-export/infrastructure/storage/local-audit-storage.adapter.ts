import { createHash } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../../common/errors/domain-error';
import { AuditStorageAdapter } from './audit-storage.adapter';

@Injectable()
export class LocalAuditStorageAdapter implements AuditStorageAdapter {
  private readonly baseDir = resolve(
    process.env.AUDIT_EXPORT_BASE_DIR ?? join(process.cwd(), 'storage', 'audit-exports'),
  );

  async writeBatch(input: {
    batchId: string;
    relativePath: string;
    content: string;
    checksum: string;
  }): Promise<{ storageUri: string; storageChecksum: string }> {
    const fullPath = join(this.baseDir, input.relativePath);
    await mkdir(dirname(fullPath), { recursive: true });

    try {
      const existingContent = await readFile(fullPath, 'utf8');
      const existingChecksum = createHash('sha256').update(Buffer.from(existingContent, 'utf8')).digest('hex');
      if (existingChecksum !== input.checksum) {
        throw new DomainError(
          'AUDIT_EXPORT_STORAGE_CONFLICT',
          'Arquivo de exportacao ja existe com conteudo diferente.',
        );
      }

      return {
        storageUri: fullPath,
        storageChecksum: existingChecksum,
      };
    } catch (error) {
      if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code !== 'ENOENT') {
        if (error instanceof DomainError) {
          throw error;
        }

        throw error;
      }
    }

    await writeFile(fullPath, input.content, { encoding: 'utf8', flag: 'wx' });

    const checksum = createHash('sha256').update(Buffer.from(input.content, 'utf8')).digest('hex');
    return {
      storageUri: fullPath,
      storageChecksum: checksum,
    };
  }

  async readBatch(storageUri: string): Promise<string> {
    const data = await readFile(storageUri);
    return data.toString('utf8');
  }
}
