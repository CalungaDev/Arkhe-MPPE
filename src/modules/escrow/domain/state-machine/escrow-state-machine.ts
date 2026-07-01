import { EscrowStatus } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';

const DEPOSIT_FAILED = 'DEPOSIT_FAILED' as EscrowStatus;
const DEPOSIT_EXPIRED = 'DEPOSIT_EXPIRED' as EscrowStatus;
const RELEASE_FAILED = 'RELEASE_FAILED' as EscrowStatus;
const REFUND_FAILED = 'REFUND_FAILED' as EscrowStatus;
const CANCELLED = 'CANCELLED' as EscrowStatus;
const MANUAL_REVIEW = 'MANUAL_REVIEW' as EscrowStatus;

const allowedTransitions: Record<string, readonly EscrowStatus[]> = {
  PENDING_DEPOSIT: ['FUNDS_SECURED', DEPOSIT_FAILED, DEPOSIT_EXPIRED, CANCELLED, MANUAL_REVIEW],
  FUNDS_SECURED: [
    'DISPATCHED',
    // DELIVERED directo sem DISPATCHED e valido para bens/servicos digitais
    // onde a entrega ocorre instantaneamente apos confirmacao de pagamento.
    // Partner pode chamar mark-delivered sem mark-dispatched previo.
    'DELIVERED',
    'DISPUTE',
    'REFUND_PENDING',
    MANUAL_REVIEW,
  ],
  DEPOSIT_FAILED: [MANUAL_REVIEW, CANCELLED],
  DEPOSIT_EXPIRED: [MANUAL_REVIEW, CANCELLED],
  DISPATCHED: ['DELIVERED', 'DISPUTE', 'REFUND_PENDING', MANUAL_REVIEW],
  DELIVERED: ['RELEASE_PENDING', 'DISPUTE', 'REFUND_PENDING', MANUAL_REVIEW],
  RELEASE_PENDING: ['COMPLETED', RELEASE_FAILED, MANUAL_REVIEW],
  RELEASE_FAILED: [MANUAL_REVIEW, 'DISPUTE'],
  COMPLETED: [],
  DISPUTE: ['RELEASE_PENDING', 'REFUND_PENDING', MANUAL_REVIEW],
  REFUND_PENDING: ['REFUNDED', REFUND_FAILED, MANUAL_REVIEW],
  REFUND_FAILED: [MANUAL_REVIEW, 'DISPUTE'],
  REFUNDED: [],
  CANCELLED: [],
  MANUAL_REVIEW: ['RELEASE_PENDING', 'REFUND_PENDING', 'DISPUTE', CANCELLED],
};

export function canTransition(from: EscrowStatus, to: EscrowStatus): boolean {
  return allowedTransitions[from]?.includes(to) ?? false;
}

export function assertEscrowTransition(from: EscrowStatus, to: EscrowStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError('ESCROW_INVALID_STATE_TRANSITION', `Transicao de estado invalida: ${from} -> ${to}.`, {
      from,
      to,
      allowed: allowedTransitions[from] ?? [],
    });
  }
}
