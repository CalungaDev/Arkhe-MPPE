import { EscrowStatus, PaymentInstructionType } from '@prisma/client';
import { mapInstructionToEscrowStatus } from './payment-instruction-to-escrow-status';

describe('mapInstructionToEscrowStatus', () => {
  it('DEPOSIT deve mapear para FUNDS_SECURED', () => {
    expect(mapInstructionToEscrowStatus(PaymentInstructionType.DEPOSIT)).toBe(EscrowStatus.FUNDS_SECURED);
  });

  it('RELEASE deve mapear para COMPLETED', () => {
    expect(mapInstructionToEscrowStatus(PaymentInstructionType.RELEASE)).toBe(EscrowStatus.COMPLETED);
  });

  it('REFUND deve mapear para REFUNDED', () => {
    expect(mapInstructionToEscrowStatus(PaymentInstructionType.REFUND)).toBe(EscrowStatus.REFUNDED);
  });
});
