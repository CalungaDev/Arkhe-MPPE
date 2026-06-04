import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { OutboxService } from '../application/outbox.service';
import { OutboxAdminController } from './outbox-admin.controller';

class AllowGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('OutboxAdminController', () => {
  let app: INestApplication;
  const outboxService = {
    listDeadLetter: jest.fn(),
    retryDeadLetter: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [OutboxAdminController],
      providers: [{ provide: OutboxService, useValue: outboxService }],
    })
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

  it('deve listar dead letters com take e partnerId', async () => {
    outboxService.listDeadLetter.mockResolvedValue([{ id: 'outbox-1' }]);

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/outbox/dead-letter?take=25&partnerId=8d10b927-5aed-4695-8c98-db76efe17f9c`);

    expect(res.status).toBe(200);
    expect(outboxService.listDeadLetter).toHaveBeenCalledWith({
      take: 25,
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
    });
  });

  it('deve reenfileirar evento do dead letter', async () => {
    outboxService.retryDeadLetter.mockResolvedValue({ retried: true, eventId: '9b75bb55-b920-4392-8511-fc0cd9c04e2f' });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/outbox/9b75bb55-b920-4392-8511-fc0cd9c04e2f/retry`, {
      method: 'POST',
    });

    expect(res.status).toBe(201);
    expect(outboxService.retryDeadLetter).toHaveBeenCalledWith('9b75bb55-b920-4392-8511-fc0cd9c04e2f');
  });
});
