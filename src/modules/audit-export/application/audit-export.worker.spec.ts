import { ConfigService } from '@nestjs/config';
import { DomainError } from '../../../common/errors/domain-error';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { AuditExportService } from './audit-export.service';
import { AuditExportWorker } from './audit-export.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('AuditExportWorker', () => {
  it('deve exportar lotes automaticos ate encontrar fila vazia', async () => {
    const auditExportService = {
      runExport: jest.fn()
        .mockResolvedValueOnce({ id: 'batch-1' })
        .mockResolvedValueOnce({ id: 'batch-2' })
        .mockRejectedValueOnce(new DomainError('AUDIT_EXPORT_EMPTY', 'Fila vazia.')),
    } as unknown as AuditExportService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'AUDIT_EXPORT_AUTO_ENABLED') return 'true';
        if (key === 'AUDIT_EXPORT_AUTO_BATCH_TAKE') return '100';
        if (key === 'AUDIT_EXPORT_AUTO_MAX_BATCHES_PER_CYCLE') return '3';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new AuditExportWorker(auditExportService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(auditExportService.runExport).toHaveBeenCalledTimes(3);
    expect(heartbeat.getState('audit-export')?.successCount).toBe(1);
  });
});
