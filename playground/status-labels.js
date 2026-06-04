export const ESCROW_STATUS_PUBLIC_LABELS = {
  PENDING_DEPOSIT: 'Awaiting funding confirmation',
  FUNDS_SECURED: 'Funding confirmed by executor',
  DEPOSIT_FAILED: 'Funding failed',
  DEPOSIT_EXPIRED: 'Funding expired',
  DISPATCHED: 'Fulfillment dispatched',
  DELIVERED: 'Fulfillment delivered',
  RELEASE_PENDING: 'Release instruction pending',
  RELEASE_FAILED: 'Release failed',
  COMPLETED: 'Release confirmed by executor',
  DISPUTE: 'DISPUTED / In dispute',
  REFUND_PENDING: 'Refund instruction pending',
  REFUND_FAILED: 'Refund failed',
  REFUNDED: 'Refund confirmed by executor',
  CANCELLED: 'Cancelled',
  MANUAL_REVIEW: 'Manual review',
};

export const FULFILLMENT_STATUS_PUBLIC_LABELS = {
  NOT_STARTED: 'Not started',
  ORDER_CREATED: 'Order created',
  DISPATCHED: 'Fulfillment dispatched',
  DELIVERED: 'Fulfillment delivered',
  BUYER_ACCEPTED: 'Buyer accepted',
  FULFILLMENT_FAILED: 'Fulfillment failed',
  NOT_APPLICABLE: 'Not applicable',
};

export const PAYMENT_INSTRUCTION_STATUS_PUBLIC_LABELS = {
  PENDING: 'Pending execution',
  PROCESSING: 'Processing in executor',
  SUCCEEDED: 'Confirmed by executor',
  FAILED: 'Failed in executor',
  UNKNOWN: 'Unknown result',
};

export function getEscrowStatusPublicLabel(status) {
  if (!status) return '-';
  return ESCROW_STATUS_PUBLIC_LABELS[status] ?? status;
}

export function getFulfillmentStatusPublicLabel(status) {
  if (!status) return '-';
  return FULFILLMENT_STATUS_PUBLIC_LABELS[status] ?? status;
}

export function getPaymentInstructionStatusPublicLabel(status) {
  if (!status) return '-';
  return PAYMENT_INSTRUCTION_STATUS_PUBLIC_LABELS[status] ?? status;
}
