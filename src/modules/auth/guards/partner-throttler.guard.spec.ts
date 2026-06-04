import { PartnerThrottlerGuard } from './partner-throttler.guard';

describe('PartnerThrottlerGuard', () => {
  it('x-partner-id cru nao deve definir quota pos-auth', async () => {
    const guard = Object.create(PartnerThrottlerGuard.prototype) as PartnerThrottlerGuard;
    (guard as unknown as { logger: { warn: jest.Mock } }).logger = { warn: jest.fn() };

    const tracker = await (guard as unknown as { getTracker: (req: unknown) => Promise<string> }).getTracker({
      headers: {
        'x-partner-id': 'partner-vitima',
        'user-agent': 'jest',
      },
      ip: '203.0.113.10',
    });

    expect(tracker.startsWith('preauth:ip:203.0.113.10')).toBe(true);
    expect(tracker.includes('partner-vitima')).toBe(false);
  });

  it('partner autenticado deve definir quota pos-auth', async () => {
    const guard = Object.create(PartnerThrottlerGuard.prototype) as PartnerThrottlerGuard;
    (guard as unknown as { logger: { warn: jest.Mock } }).logger = { warn: jest.fn() };

    const tracker = await (guard as unknown as { getTracker: (req: unknown) => Promise<string> }).getTracker({
      partner: {
        id: 'partner-real',
      },
      headers: {
        'x-partner-id': 'partner-falso',
        'user-agent': 'jest',
      },
      ip: '203.0.113.10',
    });

    expect(tracker).toBe('partner:partner-real');
  });
});
