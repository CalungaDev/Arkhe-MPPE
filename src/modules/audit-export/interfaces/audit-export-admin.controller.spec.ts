import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { AuditExportService } from '../application/audit-export.service';
import { AuditExportAdminController } from './audit-export-admin.controller';

class AllowGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('AuditExportAdminController', () => {
  let app: INestApplication;
  const auditExportService = {
    runExport: jest.fn(),
    listBatches: jest.fn(),
    getBatch: jest.fn(),
    verifyBatch: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [AuditExportAdminController],
      providers: [{ provide: AuditExportService, useValue: auditExportService }],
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

  it('deve executar exportacao de auditoria', async () => {
    auditExportService.runExport.mockResolvedValue({ id: 'batch-1' });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/audit-exports/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ take: 1000 }),
    });

    expect(res.status).toBe(201);
    expect(auditExportService.runExport).toHaveBeenCalledWith({ take: 1000 });
  });

  it('deve listar e verificar lotes', async () => {
    auditExportService.listBatches.mockResolvedValue([{ id: 'batch-1' }]);
    auditExportService.getBatch.mockResolvedValue({ id: 'batch-1' });
    auditExportService.verifyBatch.mockResolvedValue({ valid: true });

    const list = await fetch(`${await app.getUrl()}/api/v1/admin/audit-exports?take=50`);
    const detail = await fetch(`${await app.getUrl()}/api/v1/admin/audit-exports/9b75bb55-b920-4392-8511-fc0cd9c04e2f`);
    const verify = await fetch(`${await app.getUrl()}/api/v1/admin/audit-exports/9b75bb55-b920-4392-8511-fc0cd9c04e2f/verify`, {
      method: 'POST',
    });

    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
    expect(verify.status).toBe(201);
    expect(auditExportService.listBatches).toHaveBeenCalledWith(50);
    expect(auditExportService.getBatch).toHaveBeenCalledWith('9b75bb55-b920-4392-8511-fc0cd9c04e2f');
    expect(auditExportService.verifyBatch).toHaveBeenCalledWith('9b75bb55-b920-4392-8511-fc0cd9c04e2f');
  });
});
