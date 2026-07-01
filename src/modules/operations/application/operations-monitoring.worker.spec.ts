import { ConfigService } from '@nestjs/config';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OperationsMonitoringService } from './operations-monitoring.service';
import { OperationsMonitoringWorker } from './operations-monitoring.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('OperationsMonitoringWorker', () => {
  it('deve executar o ciclo de alertas', async () => {
    const operationsMonitoringService = {
      runAlertingCycle: jest.fn(async () => undefined),
    } as unknown as OperationsMonitoringService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OPS_ALERT_WORKER_ENABLED') return 'true';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new OperationsMonitoringWorker(operationsMonitoringService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(operationsMonitoringService.runAlertingCycle).toHaveBeenCalledTimes(1);
    expect(heartbeat.getState('operations-monitoring')?.successCount).toBe(1);
  });
});
