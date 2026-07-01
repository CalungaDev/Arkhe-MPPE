import { ConfigService } from '@nestjs/config';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationWorker } from './reconciliation.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('ReconciliationWorker', () => {
  it('deve reconciliar UNKNOWN e registrar heartbeat', async () => {
    const reconciliationService = {
      reconcileUnknownInstructionsBatch: jest.fn(async () => ({ runs: 2, scannedInstructions: 5 })),
    } as unknown as ReconciliationService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'RECONCILIATION_WORKER_ENABLED') return 'true';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new ReconciliationWorker(reconciliationService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(reconciliationService.reconcileUnknownInstructionsBatch).toHaveBeenCalledTimes(1);
    expect(heartbeat.getState('reconciliation')?.successCount).toBe(1);
  });
});
