import { CanActivate, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InboxService } from '../application/inbox.service';
import { InboxAdminController } from './inbox-admin.controller';

class AllowGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

describe('InboxAdminController', () => {
  let app: INestApplication;
  const inboxService = {
    listDeadLetter: jest.fn(),
    retryDeadLetter: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const testingModule = Test.createTestingModule({
      controllers: [InboxAdminController],
      providers: [{ provide: InboxService, useValue: inboxService }],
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

  it('deve listar dead letters da inbox', async () => {
    inboxService.listDeadLetter.mockResolvedValue([{ id: 'inbox-1' }]);

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/inbox/dead-letter?take=25&partnerId=8d10b927-5aed-4695-8c98-db76efe17f9c`);

    expect(res.status).toBe(200);
    expect(inboxService.listDeadLetter).toHaveBeenCalledWith({
      take: 25,
      partnerId: '8d10b927-5aed-4695-8c98-db76efe17f9c',
    });
  });

  it('deve reenfileirar evento da inbox', async () => {
    inboxService.retryDeadLetter.mockResolvedValue({ retried: true, eventId: '55f0fe81-41e3-46ec-9579-9a1fcf6c6f27' });

    const res = await fetch(`${await app.getUrl()}/api/v1/admin/inbox/55f0fe81-41e3-46ec-9579-9a1fcf6c6f27/retry`, {
      method: 'POST',
    });

    expect(res.status).toBe(201);
    expect(inboxService.retryDeadLetter).toHaveBeenCalledWith('55f0fe81-41e3-46ec-9579-9a1fcf6c6f27');
  });
});
