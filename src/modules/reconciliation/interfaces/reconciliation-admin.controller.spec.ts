import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { ReconciliationService } from '../application/reconciliation.service';
import { ReconciliationAdminController } from './reconciliation-admin.controller';

class AllowGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('ReconciliationAdminController', () => {
  let app: INestApplication;
  const reconciliationService = {
    runManual: jest.fn(),
    listRuns: jest.fn(),
    getRun: jest.fn(),
    listItems: jest.fn(),
    resolveItem: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [ReconciliationAdminController],
      providers: [
        { provide: ReconciliationService, useValue: reconciliationService },
      ],
    })
      .overrideGuard(InternalOperationsAuthGuard)
      .useValue(new AllowGuard())
      .overrideGuard(AdminAuthGuard)
      .useValue(new AllowGuard());

    const moduleRef = await testingModule.compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    await app.listen(0);
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('deve disparar reconciliacao manual', async () => {
    reconciliationService.runManual.mockResolvedValue({ id: 'run-1' });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/reconciliation/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        partnerId: 'fce4f735-926d-4a0e-a0d9-7efd39f31201',
        providerCode: 'SANDBOX_PSP',
        businessDate: '2026-04-26T00:00:00.000Z',
      }),
    });

    expect(res.status).toBe(201);
    expect(reconciliationService.runManual).toHaveBeenCalledWith({
      partnerId: 'fce4f735-926d-4a0e-a0d9-7efd39f31201',
      providerCode: 'SANDBOX_PSP',
      businessDate: new Date('2026-04-26T00:00:00.000Z'),
    });
  });

  it('deve listar runs e items', async () => {
    reconciliationService.listRuns.mockResolvedValue([{ id: 'run-1' }]);
    reconciliationService.listItems.mockResolvedValue([{ id: 'item-1' }]);

    const runs = await fetch(`${await app.getUrl()}/api/v1/admin/reconciliation/runs?providerCode=SANDBOX_PSP&take=10`);
    const items = await fetch(`${await app.getUrl()}/api/v1/admin/reconciliation/items?severity=CRITICAL&status=OPEN&take=10`);

    expect(runs.status).toBe(200);
    expect(items.status).toBe(200);
    expect(reconciliationService.listRuns).toHaveBeenCalledWith({
      providerCode: 'SANDBOX_PSP',
      take: 10,
    });
    expect(reconciliationService.listItems).toHaveBeenCalledWith({
      severity: 'CRITICAL',
      status: 'OPEN',
      take: 10,
    });
  });

  it('deve rejeitar uuid invalido', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/admin/reconciliation/runs/not-a-uuid`);
    expect(res.status).toBe(400);
  });
});
