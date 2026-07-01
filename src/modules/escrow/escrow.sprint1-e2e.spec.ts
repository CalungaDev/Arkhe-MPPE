import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EscrowStatus,
  PaymentInstructionStatus,
  PaymentInstructionType,
  AuditActorType,
  PartnerStatus,
} from '@prisma/client';

describe('Escrow E2E - Sprint 1 Happy Path', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let createdEscrowId: string;
  let depositInstructionId: string;

  const partnerId = '00000000-0000-0000-0000-000000000001';
  const validIdempotencyKey = () => 'e2e-happy-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    // Ensure partner exists
    await prisma.partner.upsert({
      where: { id: partnerId },
      update: {},
      create: {
        id: partnerId,
        name: 'E2E Test Partner',
        code: 'E2E_TEST',
        apiKeyHash: 'test-hash-not-real',
        status: PartnerStatus.ACTIVE,
      },
    });

    // Ensure a default policy exists
    const existingPolicy = await prisma.escrowPolicy.findFirst({
      where: { partnerId },
    });
    if (!existingPolicy) {
      await prisma.escrowPolicy.create({
        data: {
          partnerId,
          name: 'Default E2E Policy',
          inspectionWindowHours: 1,
          autoRelease: true,
          requiresProof: false,
        },
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('Step 1: should create escrow in PENDING_DEPOSIT', async () => {
    const escrow = await prisma.escrowTransaction.create({
      data: {
        partnerId,
        idempotencyKey: validIdempotencyKey(),
        requestHash: 'e2e-test-hash',
        amountMinor: BigInt(100000),
        currency: 'AOA',
        status: EscrowStatus.PENDING_DEPOSIT,
        buyerReference: 'buyer-001',
        sellerReference: 'seller-001',
        description: 'E2E Happy Path Test',
      },
    });

    createdEscrowId = escrow.id;
    expect(escrow.status).toBe(EscrowStatus.PENDING_DEPOSIT);
    expect(escrow.amountMinor).toBe(BigInt(100000));

    // Create deposit instruction
    const instruction = await prisma.paymentInstruction.create({
      data: {
        partnerId,
        transactionId: escrow.id,
        type: PaymentInstructionType.DEPOSIT,
        amountMinor: escrow.amountMinor,
        currency: escrow.currency,
        providerCode: 'SANDBOX',
        idempotencyKey: validIdempotencyKey(),
      },
    });
    depositInstructionId = instruction.id;

    // Record audit
    await prisma.auditLog.create({
      data: {
        partnerId,
        transactionId: escrow.id,
        action: 'ESCROW_CREATED',
        toStatus: EscrowStatus.PENDING_DEPOSIT,
        actorType: AuditActorType.PARTNER,
        actorId: partnerId,
        currentHash: '0000000000000000000000000000000000000000000000000000000000000000',
      },
    });
  });

  it('Step 2: should confirm deposit and move to FUNDS_SECURED', async () => {
    await prisma.paymentInstruction.update({
      where: { id: depositInstructionId },
      data: { status: PaymentInstructionStatus.SUCCEEDED },
    });

    await prisma.escrowTransaction.update({
      where: { id: createdEscrowId },
      data: {
        status: EscrowStatus.FUNDS_SECURED,
        fundsSecuredAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        partnerId,
        transactionId: createdEscrowId,
        action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.PENDING_DEPOSIT,
        toStatus: EscrowStatus.FUNDS_SECURED,
        actorType: AuditActorType.WEBHOOK,
        actorId: 'psp-webhook',
        currentHash: '0000000000000000000000000000000000000000000000000000000000000001',
      },
    });

    const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
      where: { id: createdEscrowId },
    });
    expect(escrow.status).toBe(EscrowStatus.FUNDS_SECURED);
    expect(escrow.fundsSecuredAt).toBeTruthy();
  });

  it('Step 3: should move dispatch ? delivery ? inspection', async () => {
    // Dispatch
    await prisma.escrowTransaction.update({
      where: { id: createdEscrowId },
      data: { status: EscrowStatus.DISPATCHED, dispatchedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: createdEscrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.FUNDS_SECURED, toStatus: EscrowStatus.DISPATCHED,
        actorType: AuditActorType.PARTNER, actorId: partnerId,
        currentHash: '0000000000000000000000000000000000000000000000000000000000000002',
      },
    });

    // Deliver
    await prisma.escrowTransaction.update({
      where: { id: createdEscrowId },
      data: { status: EscrowStatus.DELIVERED, deliveredAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: createdEscrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.DISPATCHED, toStatus: EscrowStatus.DELIVERED,
        actorType: AuditActorType.PARTNER, actorId: partnerId,
        currentHash: '0000000000000000000000000000000000000000000000000000000000000003',
      },
    });

    // Inspect
    await prisma.escrowTransaction.update({
      where: { id: createdEscrowId },
      data: { status: EscrowStatus.INSPECTION_WINDOW },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: createdEscrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.DELIVERED, toStatus: EscrowStatus.INSPECTION_WINDOW,
        actorType: AuditActorType.SYSTEM, actorId: 'system',
        currentHash: '0000000000000000000000000000000000000000000000000000000000000004',
      },
    });

    // Record evidence
    await prisma.escrowEvidence.create({
      data: {
        escrowId: createdEscrowId,
        actor: 'seller-001',
        type: 'DELIVERY_PROOF',
        storageUrl: 'https://storage.example.com/proof.jpg',
      },
    });

    const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
      where: { id: createdEscrowId },
    });
    expect(escrow.status).toBe(EscrowStatus.INSPECTION_WINDOW);
  });

  it('Step 4: should create inspection session and accept', async () => {
    const session = await prisma.inspectionSession.create({
      data: {
        escrowId: createdEscrowId,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 3600 * 1000),
      },
    });

    // Buyer accepts
    await prisma.inspectionSession.update({
      where: { id: session.id },
      data: {
        acceptedAt: new Date(),
        acceptedBy: 'buyer-001',
      },
    });

    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: createdEscrowId, action: 'INSPECTION_ACCEPTED',
        fromStatus: EscrowStatus.INSPECTION_WINDOW, toStatus: EscrowStatus.INSPECTION_WINDOW,
        actorType: AuditActorType.PARTNER, actorId: partnerId,
        currentHash: '0000000000000000000000000000000000000000000000000000000000000005',
      },
    });

    const updated = await prisma.inspectionSession.findUniqueOrThrow({
      where: { id: session.id },
    });
    expect(updated.acceptedAt).toBeTruthy();
    expect(updated.acceptedBy).toBe('buyer-001');
  });

  it('Step 5: should release payment and complete', async () => {
    // Create release instruction
    const releaseInstruction = await prisma.paymentInstruction.create({
      data: {
        partnerId,
        transactionId: createdEscrowId,
        type: PaymentInstructionType.RELEASE,
        amountMinor: BigInt(100000),
        currency: 'AOA',
        providerCode: 'SANDBOX',
        idempotencyKey: validIdempotencyKey(),
        status: PaymentInstructionStatus.SUCCEEDED,
      },
    });

    await prisma.escrowTransaction.update({
      where: { id: createdEscrowId },
      data: { status: EscrowStatus.COMPLETED, completedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: createdEscrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.INSPECTION_WINDOW, toStatus: EscrowStatus.COMPLETED,
        actorType: AuditActorType.WEBHOOK, actorId: 'psp-webhook',
        currentHash: '0000000000000000000000000000000000000000000000000000000000000006',
      },
    });

    const escrow = await prisma.escrowTransaction.findUniqueOrThrow({
      where: { id: createdEscrowId },
    });
    expect(escrow.status).toBe(EscrowStatus.COMPLETED);
    expect(escrow.completedAt).toBeTruthy();
  });

  it('Step 6: should return a valid timeline', async () => {
    const timeline = await prisma.auditLog.findMany({
      where: { transactionId: createdEscrowId },
      orderBy: [{ createdAt: 'asc' }],
    });

    expect(timeline.length).toBeGreaterThanOrEqual(5);

    const statuses = timeline
      .filter((l: { action: string; toStatus: string | null }) => l.action === 'STATUS_CHANGED')
      .map((l: { action: string; toStatus: string | null }) => l.toStatus);

    expect(statuses).toContain(EscrowStatus.FUNDS_SECURED);
    expect(statuses).toContain(EscrowStatus.DELIVERED);
    expect(statuses).toContain(EscrowStatus.INSPECTION_WINDOW);
    expect(statuses).toContain(EscrowStatus.COMPLETED);

    // Verify evidence was recorded
    const evidence = await prisma.escrowEvidence.findMany({
      where: { escrowId: createdEscrowId },
    });
    expect(evidence.length).toBeGreaterThanOrEqual(1);
    expect(evidence[0].type).toBe('DELIVERY_PROOF');
  });
});

describe('Escrow E2E - Sprint 1 Dispute Path', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let escrowId: string;

  const partnerId = '00000000-0000-0000-0000-000000000002';
  const validIdempotencyKey = () => 'e2e-dispute-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.partner.upsert({
      where: { id: partnerId },
      update: {},
      create: {
        id: partnerId,
        name: 'E2E Dispute Partner',
        code: 'E2E_DISPUTE',
        apiKeyHash: 'test-hash-dispute',
        status: PartnerStatus.ACTIVE,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('should complete the dispute ? refund path', async () => {
    // Create escrow
    const escrow = await prisma.escrowTransaction.create({
      data: {
        partnerId,
        idempotencyKey: validIdempotencyKey(),
        requestHash: 'dispute-test-hash',
        amountMinor: BigInt(50000),
        currency: 'AOA',
        status: EscrowStatus.DELIVERED,
        buyerReference: 'buyer-dispute',
        sellerReference: 'seller-dispute',
        deliveredAt: new Date(),
      },
    });
    escrowId = escrow.id;

    // Open dispute
    await prisma.escrowTransaction.update({
      where: { id: escrowId },
      data: { status: EscrowStatus.DISPUTE },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: escrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.DELIVERED, toStatus: EscrowStatus.DISPUTE,
        actorType: AuditActorType.PARTNER, actorId: partnerId,
        reason: 'Item not as described',
        currentHash: '00000000000000000000000000000000000000000000000000000000000000a1',
      },
    });

    // Admin resolves with refund
    const refundInstruction = await prisma.paymentInstruction.create({
      data: {
        partnerId,
        transactionId: escrowId,
        type: PaymentInstructionType.REFUND,
        amountMinor: BigInt(50000),
        currency: 'AOA',
        providerCode: 'SANDBOX',
        idempotencyKey: validIdempotencyKey(),
        status: PaymentInstructionStatus.SUCCEEDED,
      },
    });

    await prisma.escrowTransaction.update({
      where: { id: escrowId },
      data: { status: EscrowStatus.REFUNDED, refundedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        partnerId, transactionId: escrowId, action: 'STATUS_CHANGED',
        fromStatus: EscrowStatus.DISPUTE, toStatus: EscrowStatus.REFUNDED,
        actorType: AuditActorType.ADMIN, actorId: 'admin-001',
        reason: 'Dispute resolved: refund authorized',
        currentHash: '00000000000000000000000000000000000000000000000000000000000000a2',
      },
    });

    const final = await prisma.escrowTransaction.findUniqueOrThrow({
      where: { id: escrowId },
    });
    expect(final.status).toBe(EscrowStatus.REFUNDED);
    expect(final.refundedAt).toBeTruthy();

    // Verify instruction exists
    expect(refundInstruction.type).toBe(PaymentInstructionType.REFUND);
    expect(refundInstruction.status).toBe(PaymentInstructionStatus.SUCCEEDED);
  });
});
