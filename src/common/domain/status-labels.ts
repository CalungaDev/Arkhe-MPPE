export const ESCROW_STATUS_PUBLIC_LABELS = {
  PENDING_DEPOSIT: 'Aguardando funding',
  FUNDS_SECURED: 'Fundos confirmados pelo executor',
  DEPOSIT_FAILED: 'Funding failed',
  DEPOSIT_EXPIRED: 'Funding expired',
  DISPATCHED: 'Fulfillment: dispatched',
  DELIVERED: 'Fulfillment: delivered',
  RELEASE_PENDING: 'Instruction de release pendente',
  RELEASE_FAILED: 'Release failed',
  COMPLETED: 'Release confirmado pelo executor',
  DISPUTE: 'DISPUTED / Em disputa',
  REFUND_PENDING: 'Instruction de refund pendente',
  REFUND_FAILED: 'Refund failed',
  REFUNDED: 'Refund confirmado pelo executor',
  CANCELLED: 'Cancelled',
  MANUAL_REVIEW: 'Manual review',
} as const;

export const FULFILLMENT_STATUS_PUBLIC_LABELS = {
  NOT_STARTED: 'Nao iniciado',
  ORDER_CREATED: 'Order created',
  DISPATCHED: 'Fulfillment: dispatched',
  DELIVERED: 'Fulfillment: delivered',
  BUYER_ACCEPTED: 'Buyer accepted',
  FULFILLMENT_FAILED: 'Fulfillment failed',
  NOT_APPLICABLE: 'Nao aplicavel',
} as const;

export const PAYMENT_INSTRUCTION_STATUS_PUBLIC_LABELS = {
  PENDING: 'Pendente de execucao',
  PROCESSING: 'Processando no executor',
  SUCCEEDED: 'Confirmada pelo executor',
  FAILED: 'Falhou no executor',
  UNKNOWN: 'Resultado desconhecido',
} as const;

export function getEscrowStatusPublicLabel(status: string | null | undefined): string {
  if (!status) return '-';
  return ESCROW_STATUS_PUBLIC_LABELS[status as keyof typeof ESCROW_STATUS_PUBLIC_LABELS] ?? status;
}

export function getFulfillmentStatusPublicLabel(status: string | null | undefined): string {
  if (!status) return '-';
  return FULFILLMENT_STATUS_PUBLIC_LABELS[status as keyof typeof FULFILLMENT_STATUS_PUBLIC_LABELS] ?? status;
}

export function getPaymentInstructionStatusPublicLabel(status: string | null | undefined): string {
  if (!status) return '-';
  return PAYMENT_INSTRUCTION_STATUS_PUBLIC_LABELS[status as keyof typeof PAYMENT_INSTRUCTION_STATUS_PUBLIC_LABELS] ?? status;
}

