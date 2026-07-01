import { ConfigService } from '@nestjs/config';
import { EscrowStatus } from '@prisma/client';
import { WorkerHeartbeatService } from '../../../common/observability/worker-heartbeat.service';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { EscrowTransitionService } from './services/escrow-transition.service';
import { DepositExpirationWorker } from './deposit-expiration.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('DepositExpirationWorker', () => {
  const makeEscrow = (overrides: Partial<{ id: string; expiresAt: Date | null }> = {}) => ({
    id: overrides.id ?? 'escrow-1',
    status: EscrowStatus.PENDING_DEPOSIT,
    expiresAt: overrides.expiresAt ?? new Date(Date.now() - 3600 * 1000),
    partner: {
      id: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      code: 'partner-a',
      name: 'Partner A',
      status: 'ACTIVE' as const,
    },
    metadata: null,
  });

  const makeConfig = (overrides: Record<string, string> = {}) => ({
    get: jest.fn((key: string) => overrides[key] ?? undefined),
  } as unknown as ConfigService);

  it('deve expirar escrows com expiresAt < now e status PENDING_DEPOSIT', async () => {
    const escrowRepo = {
      reclaimStaleLeases: jest.fn(async () => 0),
      claimBatchForProcessing: jest.fn(async () => [
        makeEscrow({ id: 'escrow-expired-1', expiresAt: new Date(Date.now() - 7200 * 1000) }),
        makeEscrow({ id: 'escrow-expired-2', expiresAt: new Date(Date.now() - 3600 * 1000) }),
      ]),
      releaseLock: jest.fn(async () => true),
    } as unknown as EscrowRepository;

    const transitionService = {
      transitionStatus: jest.fn(async () => ({})),
    } as unknown as EscrowTransitionService;

    const configService = makeConfig({
      DEPOSIT_EXPIRATION_WORKER_ENABLED: 'true',
      DEPOSIT_EXPIRATION_BATCH_SIZE: '10',
      DEPOSIT_EXPIRATION_LEASE_SECONDS: '120',
    });

    const heartbeat = new WorkerHeartbeatService();
    const worker = new DepositExpirationWorker(escrowRepo, transitionService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(escrowRepo.reclaimStaleLeases).toHaveBeenCalledWith(120);
    expect(escrowRepo.claimBatchForProcessing).toHaveBeenCalledWith(
      expect.objectContaining({ statuses: [EscrowStatus.PENDING_DEPOSIT], limit: 10 }),
    );
    expect(transitionService.transitionStatus).toHaveBeenCalledTimes(2);
    expect(escrowRepo.releaseLock).toHaveBeenCalledTimes(2);
    expect(heartbeat.getState('deposit-expiration')?.successCount).toBe(1);
  });

  it('deve ignorar escrows com expiresAt no futuro e liberar o lock', async () => {
    const futureEscrow = makeEscrow({ id: 'escrow-future', expiresAt: new Date(Date.now() + 3600 * 1000) });

    const escrowRepo = {
      reclaimStaleLeases: jest.fn(async () => 0),
      claimBatchForProcessing: jest.fn(async () => [futureEscrow]),
      releaseLock: jest.fn(async () => true),
    } as unknown as EscrowRepository;

    const transitionService = {
      transitionStatus: jest.fn(),
    } as unknown as EscrowTransitionService;

    const configService = makeConfig({
      DEPOSIT_EXPIRATION_WORKER_ENABLED: 'true',
      DEPOSIT_EXPIRATION_BATCH_SIZE: '10',
      DEPOSIT_EXPIRATION_LEASE_SECONDS: '120',
    });

    const heartbeat = new WorkerHeartbeatService();
    const worker = new DepositExpirationWorker(escrowRepo, transitionService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(transitionService.transitionStatus).not.toHaveBeenCalled();
    expect(escrowRepo.releaseLock).toHaveBeenCalledWith('escrow-future', expect.any(String));
    expect(heartbeat.getState('deposit-expiration')?.successCount).toBe(1);
  });

  it('nao deve executar quando o worker esta desabilitado', async () => {
    const escrowRepo = {
      reclaimStaleLeases: jest.fn(),
      claimBatchForProcessing: jest.fn(),
      releaseLock: jest.fn(),
    } as unknown as EscrowRepository;

    const transitionService = {
      transitionStatus: jest.fn(),
    } as unknown as EscrowTransitionService;

    const configService = makeConfig({ DEPOSIT_EXPIRATION_WORKER_ENABLED: 'false' });

    const heartbeat = new WorkerHeartbeatService();
    const worker = new DepositExpirationWorker(escrowRepo, transitionService, configService, heartbeat, mockGracefulShutdownService);

    await worker.handleTick();

    expect(escrowRepo.claimBatchForProcessing).not.toHaveBeenCalled();
    expect(transitionService.transitionStatus).not.toHaveBeenCalled();
  });
});
