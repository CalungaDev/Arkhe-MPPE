import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { OperationsMonitoringService } from '../application/operations-monitoring.service';
import { OperationsAdminController } from './operations-admin.controller';

class AllowGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('OperationsAdminController', () => {
  let app: INestApplication;
  const operationsMonitoringService = {
    getDashboard: jest.fn(),
    evaluateAlerts: jest.fn(),
    getInspectionWindowDashboard: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [OperationsAdminController],
      providers: [{ provide: OperationsMonitoringService, useValue: operationsMonitoringService }],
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

  it('deve retornar dashboard e alertas operacionais', async () => {
    operationsMonitoringService.getDashboard.mockResolvedValue({ outbox: { backlog: 0 } });
    operationsMonitoringService.evaluateAlerts.mockResolvedValue([{ code: 'OUTBOX_BACKLOG_HIGH' }]);

    const dashboard = await fetch(`${await app.getUrl()}/api/v1/admin/ops/dashboard`);
    const alerts = await fetch(`${await app.getUrl()}/api/v1/admin/ops/alerts`);

    expect(dashboard.status).toBe(200);
    expect(alerts.status).toBe(200);
    expect(operationsMonitoringService.getDashboard).toHaveBeenCalledTimes(1);
    expect(operationsMonitoringService.evaluateAlerts).toHaveBeenCalledTimes(1);
  });

  it('deve consultar inspection window com paginação', async () => {
    operationsMonitoringService.getInspectionWindowDashboard.mockResolvedValue({ pagination: { page: 1 } });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/ops/inspection-window?partnerId=8d10b927-5aed-4695-8c98-db76efe17f9c&page=2&pageSize=10`);

    expect(res.status).toBe(200);
    expect(operationsMonitoringService.getInspectionWindowDashboard).toHaveBeenCalledWith({
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
      page: 2,
      pageSize: 10,
    });
  });

  it('deve rejeitar paginação invalida', async () => {
    const res = await fetch(`${await app.getUrl()}/api/v1/admin/ops/inspection-window?page=0&pageSize=200`);
    expect(res.status).toBe(400);
  });
});
