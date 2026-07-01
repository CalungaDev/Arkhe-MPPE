import { ConfigService } from '@nestjs/config';
import { PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { EscrowService } from '../../escrow/application/escrow.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { PaymentInstructionRepository } from '../../payment-instruction/infrastructure/payment-instruction.repository';
import { PaymentInstructionReconciliationService } from './payment-instruction-reconciliation.service';

describe('PaymentInstructionReconciliationService', () => {
  const makeInstruction = (overrides: Record<string, unknown> = {}) => ({
    id: 'pi-1',
    partnerId: 'partner-1',
    transactionId: 'trx-1',
    type: PaymentInstructionType.RELEASE,
    status: PaymentInstructionStatus.PROCESSING,
    amountMinor: 1000n,
    currency: 'AOA',
    providerCode: 'mock',
    providerReference: 'prov-ref-1',
    idempotencyKey: 'release:trx-1',
    failureCode: null,
    failureMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    partner: {
      id: 'partner-1',
      code: 'partner-1',
      name: 'Partner 1',
      status: PartnerStatus.ACTIVE,
    },
    ...overrides,
  });

  it('deve aplicar SUCCEEDED quando provedor confirmar sucesso', async () => {
    const paymentInstructionRepository = {
      claimReconciliationBatch: jest.fn(async () => [makeInstruction()]),
      releaseLock: jest.fn(async () => true),
      update: jest.fn(async () => ({})),
    } as unknown as PaymentInstructionRepository;

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'PAYMENT_RECONCILIATION_BATCH_SIZE') return '50';
        if (key === 'PAYMENT_RECONCILIATION_PENDING_MAX_AGE_SECONDS') return '300';
        if (key === 'PAYMENT_RECONCILIATION_FAILED_SUSPECT_MAX_AGE_SECONDS') return '120';
        if (key === 'PAYMENT_RECONCILIATION_LEASE_SECONDS') return '300';
        return undefined;
      }),
    } as unknown as ConfigService;

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'SUCCEEDED',
        providerReference: 'prov-ref-1',
      })),
    } as unknown as PaymentOrchestratorService;

    const service = new PaymentInstructionReconciliationService(
      escrowService,
      configService,
      paymentOrchestrator,
      paymentInstructionRepository,
    );

    const result = await service.reconcileBatch();

    expect(result.scanned).toBe(1);
    expect(result.succeeded).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(1);
    expect((paymentInstructionRepository.releaseLock as jest.Mock).mock.calls.length).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls[0][0].source).toBe(
      'PAYMENT_RECONCILIATION',
    );
  });

  it('deve manter UNKNOWN quando instrucao nao for encontrada no provedor', async () => {
    const paymentInstructionRepository = {
      claimReconciliationBatch: jest.fn(async () => [
        makeInstruction({
          id: 'pi-2',
          type: PaymentInstructionType.DEPOSIT,
          status: PaymentInstructionStatus.UNKNOWN,
          providerReference: 'missing-ref',
          idempotencyKey: 'deposit:trx-2',
          failureCode: 'PROVIDER_DISPATCH_UNKNOWN',
          failureMessage: 'status indefinido',
        }),
      ]),
      releaseLock: jest.fn(async () => true),
      update: jest.fn(async () => ({})),
    } as unknown as PaymentInstructionRepository;

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'PAYMENT_RECONCILIATION_BATCH_SIZE') return '50';
        if (key === 'PAYMENT_RECONCILIATION_PENDING_MAX_AGE_SECONDS') return '300';
        if (key === 'PAYMENT_RECONCILIATION_FAILED_SUSPECT_MAX_AGE_SECONDS') return '120';
        if (key === 'PAYMENT_RECONCILIATION_LEASE_SECONDS') return '300';
        return undefined;
      }),
    } as unknown as ConfigService;

    const paymentOrchestrator = {
      getTransactionStatus: jest.fn(async () => ({
        status: 'NOT_FOUND',
        reason: 'nao encontrado',
      })),
    } as unknown as PaymentOrchestratorService;

    const service = new PaymentInstructionReconciliationService(
      escrowService,
      configService,
      paymentOrchestrator,
      paymentInstructionRepository,
    );

    const result = await service.reconcileBatch();

    expect(result.scanned).toBe(1);
    expect(result.notFound).toBe(1);
    expect((paymentInstructionRepository.update as jest.Mock).mock.calls.length).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(0);
    expect((paymentInstructionRepository.releaseLock as jest.Mock).mock.calls.length).toBe(1);

    const updateCall = (paymentInstructionRepository.update as jest.Mock).mock.calls[0];
    expect(updateCall[0]).toBe('pi-2');
    expect(updateCall[1].status).toBe(PaymentInstructionStatus.UNKNOWN);
    expect(updateCall[1].failureCode).toBe('PROVIDER_RECON_STATUS_NOT_FOUND');
  });
});
