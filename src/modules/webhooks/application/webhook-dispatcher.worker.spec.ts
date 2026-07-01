import { ConfigService } from '@nestjs/config';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { OutboxService } from './outbox.service';
import { WebhookDispatcherWorker } from './webhook-dispatcher.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('WebhookDispatcherWorker', () => {
  it('deve despachar webhooks e registrar heartbeat', async () => {
    const outboxService = {
      processPendingEvents: jest.fn(async () => ({ processedCount: 3, deadLetterCount: 1, backlog: 0 })),
    } as unknown as OutboxService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'OUTBOX_WORKER_ENABLED') return 'true';
        if (key === 'OUTBOX_WORKER_INTERVAL_MS') return '1000';
        if (key === 'WEBHOOK_DISPATCHER_WORKER_ID') return 'dispatcher-test';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new WebhookDispatcherWorker(outboxService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(outboxService.processPendingEvents).toHaveBeenCalledWith('dispatcher-test');
    expect(heartbeat.getState('webhook-dispatcher')?.successCount).toBe(1);
  });
});
