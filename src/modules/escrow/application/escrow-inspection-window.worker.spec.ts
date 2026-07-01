import { ConfigService } from '@nestjs/config';
import { AuditActorType, EscrowStatus, PartnerStatus } from '@prisma/client';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { EscrowService } from './escrow.service';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { EscrowInspectionWindowWorker } from './escrow-inspection-window.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('EscrowInspectionWindowWorker', () => {
  it('deve auto-entregar DIGITAL_P2P e auto-liberar DELIVERED expirado', async () => {
    const escrowRepository = {
      reclaimStaleLeases: jest.fn(async () => 0),
      releaseLock: jest.fn(async () => true),
      claimBatchForProcessing: jest.fn(async () => [
        {
          id: 'escrow-digital',
          status: EscrowStatus.DISPATCHED,
          dispatchedAt: new Date(Date.now() - 4000 * 1000),
          deliveredAt: null,
          metadata: { escrowStrategy: 'DIGITAL_P2P' },
          partner: {
            id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
            code: 'partner-a',
            name: 'Partner A',
            status: PartnerStatus.ACTIVE,
            apiKeyScopes: [],
          },
        },
        {
          id: 'escrow-delivered',
          status: EscrowStatus.DELIVERED,
          dispatchedAt: null,
          deliveredAt: new Date(Date.now() - 4000 * 1000),
          metadata: { escrowStrategy: 'STANDARD' },
          partner: {
            id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
            code: 'partner-a',
            name: 'Partner A',
            status: PartnerStatus.ACTIVE,
            apiKeyScopes: [],
          },
        },
        {
          id: 'escrow-milestone',
          status: EscrowStatus.DELIVERED,
          dispatchedAt: null,
          deliveredAt: new Date(Date.now() - 4000 * 1000),
          metadata: { escrowStrategy: 'SERVICES_MILESTONE' },
          partner: {
            id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
            code: 'partner-a',
            name: 'Partner A',
            status: PartnerStatus.ACTIVE,
            apiKeyScopes: [],
          },
        },
      ]),
    } as unknown as EscrowRepository;

    const escrowService = {
      transitionStatus: jest.fn(async () => ({})),
      releasePayment: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'ESCROW_INSPECTION_WORKER_ENABLED') return 'true';
        if (key === 'ESCROW_INSPECTION_WINDOW_SECONDS') return '1800';
        if (key === 'ESCROW_DIGITAL_AUTORELEASE_SECONDS') return '1800';
        if (key === 'ESCROW_INSPECTION_AUTORELEASE_BATCH_SIZE') return '10';
        if (key === 'ESCROW_INSPECTION_LEASE_SECONDS') return '60';
        return undefined;
      }),
    } as unknown as ConfigService;

    const heartbeat = new WorkerHeartbeatService();
    const worker = new EscrowInspectionWindowWorker(escrowRepository, escrowService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(escrowService.transitionStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: 'escrow-digital',
        toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.SYSTEM,
        source: 'SYSTEM_OPERATION',
      }),
    );
    expect(escrowService.releasePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: 'escrow-delivered',
        idempotencyKey: 'auto-release-standard-escrow-delivered',
        source: 'SYSTEM_AUTORELEASE',
      }),
    );
    expect(escrowService.releasePayment).not.toHaveBeenCalledWith(
      expect.objectContaining({ transactionId: 'escrow-milestone' }),
    );
    expect(heartbeat.getState('escrow-inspection-window')?.successCount).toBe(1);
  });
});
