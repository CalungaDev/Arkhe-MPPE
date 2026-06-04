import { EscrowStatus } from '@prisma/client';
import { EscrowRepository } from './escrow.repository';

describe('EscrowRepository Integration', () => {
  it('partner A não consegue ler escrow do partner B', async () => {
    const rows = [
      {
        id: 'escrow-b',
        partnerId: 'partner-b',
        externalReference: null,
        idempotencyKey: 'idem-b',
        requestHash: 'hash',
        amountMinor: 1000n,
        currency: 'AOA',
        status: EscrowStatus.PENDING_DEPOSIT,
        version: 1,
        buyerReference: 'b',
        sellerReference: 's',
        description: null,
        metadata: null,
        expiresAt: null,
        fundsSecuredAt: null,
        dispatchedAt: null,
        deliveredAt: null,
        completedAt: null,
        refundedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const prisma = {
      escrowTransaction: {
        findFirst: jest.fn(async ({ where }: { where: { partnerId: string; id: string } }) => {
          return (
            rows.find((row) => row.partnerId === where.partnerId && row.id === where.id) ?? null
          );
        }),
      },
    };

    const repository = new EscrowRepository(prisma as never);
    const found = await repository.findByIdForPartner('partner-a', 'escrow-b');

    expect(found).toBeNull();
  });
});
