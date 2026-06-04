export const OUTBOX_EVENT_PAYMENT_INSTRUCTION_DISPATCH = 'payment_instruction.dispatch';
export const OUTBOX_EVENT_PAYMENT_DEPOSIT_REQUESTED = 'payment.deposit.requested';
export const OUTBOX_EVENT_ESCROW_STATUS_CHANGED = 'escrow.status.changed';

export type PaymentInstructionDispatchOutboxPayload = {
  paymentInstructionId: string;
  escrowId?: string;
  amountMinor?: string;
  currency?: string;
  providerCode?: string;
};
