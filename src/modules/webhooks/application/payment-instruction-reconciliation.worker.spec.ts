import { PaymentInstructionReconciliationService } from './payment-instruction-reconciliation.service';
import { PaymentInstructionReconciliationWorker } from './payment-instruction-reconciliation.worker';

const mockGracefulShutdownService = { register: jest.fn(), isShuttingDown: false, shutdownAll: jest.fn() } as any;

describe('PaymentInstructionReconciliationWorker', () => {
  it('deve reconciliar batch com sucesso', async () => {
    const reconciliationService = {
      reconcileBatch: jest.fn(async () => ({ scanned: 2, succeeded: 1, failedConfirmed: 0, unknown: 1, notFound: 0 })),
    } as unknown as PaymentInstructionReconciliationService;

    const worker = new PaymentInstructionReconciliationWorker(reconciliationService, mockGracefulShutdownService);

    await worker.handleTick();
    await worker.handleTick();

    expect(reconciliationService.reconcileBatch).toHaveBeenCalledTimes(2);
  });
});
