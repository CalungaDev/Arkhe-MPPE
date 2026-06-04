import { ConfigService } from '@nestjs/config';
import { PartnerStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { EscrowService } from '../../escrow/application/escrow.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { PaymentInstructionReconciliationService } from './payment-instruction-reconciliation.service';

describe('PaymentInstructionReconciliationService', () => {
  it('deve aplicar SUCCEEDED quando provedor confirmar sucesso', async () => {
    const prisma = {
      paymentInstruction: {
        findMany: jest.fn(async () => [
          {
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
          },
        ]),
        update: jest.fn(async () => ({})),
      },
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'PAYMENT_RECONCILIATION_BATCH_SIZE') return '50';
        if (key === 'PAYMENT_RECONCILIATION_PENDING_MAX_AGE_SECONDS') return '300';
        if (key === 'PAYMENT_RECONCILIATION_FAILED_SUSPECT_MAX_AGE_SECONDS') return '120';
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
      prisma as never,
      escrowService,
      configService,
      paymentOrchestrator,
    );

    const result = await service.reconcileBatch();

    expect(result.scanned).toBe(1);
    expect(result.succeeded).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(1);
    expect((prisma.paymentInstruction.update as jest.Mock).mock.calls.length).toBe(0);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls[0][0].source).toBe(
      'PAYMENT_RECONCILIATION',
    );
  });

  it('deve manter UNKNOWN quando instrucao nao for encontrada no provedor', async () => {
    const prisma = {
      paymentInstruction: {
        findMany: jest.fn(async () => [
          {
            id: 'pi-2',
            partnerId: 'partner-1',
            transactionId: 'trx-2',
            type: PaymentInstructionType.DEPOSIT,
            status: PaymentInstructionStatus.UNKNOWN,
            amountMinor: 1000n,
            currency: 'AOA',
            providerCode: 'mock',
            providerReference: 'missing-ref',
            idempotencyKey: 'deposit:trx-2',
            failureCode: 'PROVIDER_DISPATCH_UNKNOWN',
            failureMessage: 'status indefinido',
            createdAt: new Date(),
            updatedAt: new Date(),
            partner: {
              id: 'partner-1',
              code: 'partner-1',
              name: 'Partner 1',
              status: PartnerStatus.ACTIVE,
            },
          },
        ]),
        update: jest.fn(async () => ({})),
      },
    };

    const escrowService = {
      applyPaymentInstructionResult: jest.fn(async () => ({})),
    } as unknown as EscrowService;

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'PAYMENT_RECONCILIATION_BATCH_SIZE') return '50';
        if (key === 'PAYMENT_RECONCILIATION_PENDING_MAX_AGE_SECONDS') return '300';
        if (key === 'PAYMENT_RECONCILIATION_FAILED_SUSPECT_MAX_AGE_SECONDS') return '120';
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
      prisma as never,
      escrowService,
      configService,
      paymentOrchestrator,
    );

    const result = await service.reconcileBatch();

    expect(result.scanned).toBe(1);
    expect(result.notFound).toBe(1);
    expect((prisma.paymentInstruction.update as jest.Mock).mock.calls.length).toBe(1);
    expect((escrowService.applyPaymentInstructionResult as jest.Mock).mock.calls.length).toBe(0);

    const updatePayload = (prisma.paymentInstruction.update as jest.Mock).mock.calls[0][0];
    expect(updatePayload.where.id).toBe('pi-2');
    expect(updatePayload.data.status).toBe(PaymentInstructionStatus.UNKNOWN);
    expect(updatePayload.data.failureCode).toBe('PROVIDER_RECON_STATUS_NOT_FOUND');
  });
});
