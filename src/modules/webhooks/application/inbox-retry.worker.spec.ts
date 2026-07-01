import { ConfigService } from '@nestjs/config';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { InboxService } from './inbox.service';
import { InboxRetryWorker } from './inbox-retry.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('InboxRetryWorker', () => {
  it('deve processar retries e registrar heartbeat', async () => {
    const inboxService = {
      processFailedEvents: jest.fn(async () => ({ processedCount: 1, deadLetterCount: 0, backlog: 0 })),
    } as unknown as InboxService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'INBOX_RETRY_WORKER_ENABLED') return 'true';
        if (key === 'INBOX_RETRY_WORKER_INTERVAL_MS') return '1000';
        if (key === 'INBOX_RETRY_WORKER_ID') return 'worker-test';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new InboxRetryWorker(inboxService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();
    await worker.handleTick();

    expect(inboxService.processFailedEvents).toHaveBeenCalledTimes(1);
    expect(inboxService.processFailedEvents).toHaveBeenCalledWith('worker-test');
    expect(heartbeat.getState('inbox-retry')?.successCount).toBe(1);
  });
});
