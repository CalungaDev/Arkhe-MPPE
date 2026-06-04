import { ConfigService } from '@nestjs/config';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OutboxService } from './outbox.service';
import { OutboxWorker } from './outbox.worker';

describe('OutboxWorker', () => {
  it('deve processar eventos e registrar heartbeat', async () => {
    const outboxService = {
      processPendingEvents: jest.fn(async () => ({ processedCount: 2, deadLetterCount: 0, backlog: 0 })),
    } as unknown as OutboxService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_WORKER_ENABLED') return 'true';
        if (key === 'OUTBOX_WORKER_INTERVAL_MS') return '1000';
        if (key === 'OUTBOX_WORKER_ID') return 'worker-test';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new OutboxWorker(outboxService, configService, heartbeat);

    await worker.handleTick();
    await worker.handleTick();

    expect(outboxService.processPendingEvents).toHaveBeenCalledTimes(1);
    expect(outboxService.processPendingEvents).toHaveBeenCalledWith('worker-test');
    expect(heartbeat.getState('outbox')?.successCount).toBe(1);
  });

  it('nao deve executar quando desabilitado', async () => {
    const outboxService = {
      processPendingEvents: jest.fn(),
    } as unknown as OutboxService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_WORKER_ENABLED') return 'false';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new OutboxWorker(outboxService, configService, heartbeat);

    await worker.handleTick();

    expect(outboxService.processPendingEvents).not.toHaveBeenCalled();
    expect(heartbeat.getState('outbox')).toBeUndefined();
  });
});
