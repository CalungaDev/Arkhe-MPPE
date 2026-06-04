import { PaymentInstructionStatus } from '@prisma/client';
import { createHmac } from 'crypto';
import { SandboxPspAdapter } from './sandbox-psp.adapter';

describe('SandboxPspAdapter contract', () => {
  const adapter = new SandboxPspAdapter();

  const baseInput = {
    partnerId: '7d3a1e75-3f28-4a6b-9d79-544302af0824',
    paymentInstructionId: '57f4f930-75e4-4cf0-99ec-8e247237741a',
    transactionId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    amountMinor: 25000000n,
    currency: 'AOA',
    idempotencyKey: 'psp-contract-001',
  };

  it('deve criar, liberar e reembolsar instrucoes de pagamento', async () => {
    const deposit = await adapter.createPaymentInstruction(baseInput);
    const release = await adapter.releasePayment(baseInput);
    const refund = await adapter.refundPayment(baseInput);

    expect(deposit.success).toBe(true);
    expect(release.success).toBe(true);
    expect(refund.success).toBe(true);
    expect(deposit.providerReference).toContain('deposit');
    expect(release.providerReference).toContain('release');
    expect(refund.providerReference).toContain('refund');
  });

  it('deve validar assinatura HMAC de webhook e parsear evento', async () => {
    const rawBody = Buffer.from(
      JSON.stringify({
        providerEventId: 'evt_01',
        eventType: 'payment.deposit.confirmed',
        partnerId: baseInput.partnerId,
        transactionId: baseInput.transactionId,
        paymentInstructionId: baseInput.paymentInstructionId,
        instructionType: 'DEPOSIT',
        instructionStatus: 'SUCCEEDED',
        providerReference: 'prov_ref_01',
        amountMinor: '25000000',
        currency: 'AOA',
        occurredAt: '2026-06-01T21:00:00.000Z',
        reason: 'ok',
      }),
      'utf8',
    );
    const timestamp = '1717275600';
    const secret = 'sandbox-secret';
    const signature = `v1=${createHmac('sha256', secret).update(`${timestamp}.${rawBody.toString('utf8')}`).digest('hex')}`;

    expect(
      await adapter.verifyWebhookSignature({
        rawBody,
        timestamp,
        signature,
        secret,
      }),
    ).toBe(true);

    const event = await adapter.parseWebhookEvent({
      rawBody,
      providerCode: adapter.providerCode,
    });

    expect(event.providerCode).toBe(adapter.providerCode);
    expect(event.instructionStatus).toBe(PaymentInstructionStatus.SUCCEEDED);
    expect(event.instructionType).toBe('DEPOSIT');
  });

  it('deve mapear status do provider para estado interno', () => {
    expect(adapter.mapProviderStatusToInternalStatus('unknown')).toBe(PaymentInstructionStatus.UNKNOWN);
    expect(adapter.mapProviderStatusToInternalStatus('processing')).toBe(PaymentInstructionStatus.PROCESSING);
    expect(adapter.mapProviderStatusToInternalStatus('succeeded')).toBe(PaymentInstructionStatus.SUCCEEDED);
  });

  it('deve resolver status de consulta do PSP simulado', async () => {
    await expect(
      adapter.fetchPaymentStatus({
        partnerId: baseInput.partnerId,
        providerCode: adapter.providerCode,
        transactionId: baseInput.transactionId,
        instructionType: 'DEPOSIT',
        providerReference: 'sandbox_timeout_case',
        idempotencyKey: baseInput.idempotencyKey,
        paymentInstructionId: baseInput.paymentInstructionId,
      }),
    ).resolves.toMatchObject({
      status: 'UNKNOWN',
      reason: expect.stringContaining('Estado indefinido'),
    });
  });

  it.each([
    'sandbox_timeout_case',
    'sandbox_5xx_case',
    'sandbox_rate-limit_case',
  ])('deve tratar %s como estado UNKNOWN', async (providerReference) => {
    const status = await adapter.fetchPaymentStatus({
      partnerId: baseInput.partnerId,
      providerCode: adapter.providerCode,
      transactionId: baseInput.transactionId,
      instructionType: 'DEPOSIT',
      providerReference,
      idempotencyKey: baseInput.idempotencyKey,
      paymentInstructionId: baseInput.paymentInstructionId,
    });

    expect(status.status).toBe('UNKNOWN');
    expect(status.reason).toContain('Estado indefinido');
  });
});
