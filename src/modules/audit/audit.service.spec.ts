import { AuditAction, AuditActorType } from '@prisma/client';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from './audit.service';

type AuditLogRow = {
  id: string;
  partnerId: string;
  transactionId: string | null;
  action: AuditAction;
  actorType: AuditActorType;
  actorId: string | null;
  fromStatus: null;
  toStatus: null;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  previousHash: string | null;
  currentHash: string;
  metadata: unknown;
  createdAt: Date;
};

describe('AuditService', () => {
  const buildHarness = () => {
    const logs: AuditLogRow[] = [];

    const tx = {
      auditLog: {
        findFirst: jest.fn(async ({ where }: { where: { partnerId: string } }) => {
          const filtered = logs.filter((log) => log.partnerId === where.partnerId);
          const sorted = [...filtered].sort((a, b) => {
            if (a.createdAt.getTime() !== b.createdAt.getTime()) {
              return b.createdAt.getTime() - a.createdAt.getTime();
            }
            return b.id.localeCompare(a.id);
          });
          const latest = sorted[0];
          return latest ? { currentHash: latest.currentHash } : null;
        }),
        create: jest.fn(async ({ data }: { data: Omit<AuditLogRow, 'id'> }) => {
          const created: AuditLogRow = {
            id: `log-${logs.length + 1}`,
            ...data,
          };
          logs.push(created);
          return created;
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (trx: typeof tx) => Promise<unknown>) => cb(tx)),
      auditLog: {
        findMany: jest.fn(async ({ where }: { where: { partnerId: string } }) =>
          logs
            .filter((log) => log.partnerId === where.partnerId)
            .sort((a, b) => {
              if (a.createdAt.getTime() !== b.createdAt.getTime()) {
                return a.createdAt.getTime() - b.createdAt.getTime();
              }
              return a.id.localeCompare(b.id);
            }),
        ),
      },
    };

    const service = new AuditService(prisma as never);
    return { service, logs, tx };
  };

  it('deve manter cadeia de hashes valida', async () => {
    const { service, tx } = buildHarness();

    await service.recordInTransaction(tx as never, {
      partnerId: 'partner-1',
      transactionId: 'trx-1',
      action: AuditAction.ESCROW_CREATED,
      actorType: AuditActorType.PARTNER,
      actorId: 'partner-1',
      reason: 'Criacao',
    });

    await service.recordInTransaction(tx as never, {
      partnerId: 'partner-1',
      transactionId: 'trx-1',
      action: AuditAction.STATUS_CHANGED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'system',
      reason: 'Mudanca',
    });

    const result = await service.validateChainIntegrity('partner-1');
    expect(result).toEqual({ isValid: true, totalLogs: 2 });
  });

  it('deve falhar quando cadeia for adulterada', async () => {
    const { service, tx, logs } = buildHarness();

    await service.recordInTransaction(tx as never, {
      partnerId: 'partner-1',
      transactionId: 'trx-1',
      action: AuditAction.ESCROW_CREATED,
      actorType: AuditActorType.PARTNER,
      actorId: 'partner-1',
    });

    await service.recordInTransaction(tx as never, {
      partnerId: 'partner-1',
      transactionId: 'trx-1',
      action: AuditAction.STATUS_CHANGED,
      actorType: AuditActorType.SYSTEM,
      actorId: 'system',
    });

    logs[1].currentHash = 'hash_corrompido';

    await expect(service.validateChainIntegrity('partner-1')).rejects.toBeInstanceOf(DomainError);
  });
});
