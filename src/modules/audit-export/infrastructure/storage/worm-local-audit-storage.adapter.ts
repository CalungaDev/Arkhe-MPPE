import { createHash } from 'crypto';
import { access, mkdir, readFile, writeFile } from 'fs/promises';
import { constants } from 'fs';
import { dirname, join, resolve } from 'path';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../../common/errors/domain-error';
import { AuditStorageAdapter } from './audit-storage.adapter';

@Injectable()
export class WormLocalAuditStorageAdapter implements AuditStorageAdapter {
  private readonly baseDir = resolve(
    process.env.AUDIT_EXPORT_BASE_DIR ?? join(process.cwd(), 'storage', 'audit-exports-worm'),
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
      await access(fullPath, constants.F_OK);
      const existingContent = await readFile(fullPath, 'utf8');
      const existingChecksum = createHash('sha256').update(Buffer.from(existingContent, 'utf8')).digest('hex');
      if (existingChecksum !== input.checksum) {
        throw new DomainError(
          'AUDIT_EXPORT_WORM_OVERWRITE_BLOCKED',
          'Arquivo WORM ja existe com conteudo diferente e nao pode ser sobrescrito.',
        );
      }

      return {
        storageUri: fullPath,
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
      storageUri: fullPath,
      storageChecksum: checksum,
    };
  }

  async readBatch(storageUri: string): Promise<string> {
    const data = await readFile(storageUri);
    return data.toString('utf8');
  }
}
