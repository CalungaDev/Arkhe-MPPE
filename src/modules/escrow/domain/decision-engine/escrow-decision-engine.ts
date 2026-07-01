import { Injectable, Logger } from '@nestjs/common';
import { AuditActorType, EscrowStatus, PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';
import { canTransition, assertEscrowTransition } from '../state-machine/escrow-state-machine';
import { assertActorCanTransition, EscrowTransitionSource } from '../state-machine/escrow-transition-actor.guard';

export type EscrowEvent =
  | 'ESCROW_CREATED'
  | 'PAYMENT_SECURED'
  | 'PAYMENT_FAILED'
  | 'DEPOSIT_EXPIRED_EVENT'
  | 'FULFILLMENT_INITIATED'
  | 'SELLER_DISPATCHED'
  | 'DELIVERY_CONFIRMED'
  | 'INSPECTION_STARTED'
  | 'BUYER_ACCEPTED'
  | 'BUYER_REJECTED'
  | 'DISPUTE_OPENED'
  | 'ADMIN_RESOLVED_RELEASE'
  | 'ADMIN_RESOLVED_REFUND'
  | 'RELEASE_EXECUTED'
  | 'RELEASE_FAILED_EVENT'
  | 'REFUND_EXECUTED'
  | 'REFUND_FAILED_EVENT'
  | 'ESCROW_CANCELLED'
  | 'INSPECTION_AUTO_RELEASED';

export interface DecisionRequest {
  escrowId: string;
  currentStatus: EscrowStatus;
  event: EscrowEvent;
  actorType: AuditActorType;
  source: EscrowTransitionSource;
  actorId?: string;
  instructionType?: PaymentInstructionType;
  instructionStatus?: PaymentInstructionStatus;
}

export interface DecisionResult {
  allowed: boolean;
  nextState: EscrowStatus | null;
  reason?: string;
}

const EVENT_TO_STATE: Record<EscrowEvent, EscrowStatus> = {
  ESCROW_CREATED: 'PENDING_DEPOSIT' as EscrowStatus,
  PAYMENT_SECURED: 'FUNDS_SECURED' as EscrowStatus,
  PAYMENT_FAILED: 'DEPOSIT_FAILED' as EscrowStatus,
  DEPOSIT_EXPIRED_EVENT: 'DEPOSIT_EXPIRED' as EscrowStatus,
  FULFILLMENT_INITIATED: 'FULFILLMENT_PENDING' as EscrowStatus,
  SELLER_DISPATCHED: 'DISPATCHED' as EscrowStatus,
  DELIVERY_CONFIRMED: 'DELIVERED' as EscrowStatus,
  INSPECTION_STARTED: 'INSPECTION_WINDOW' as EscrowStatus,
  BUYER_ACCEPTED: 'COMPLETED' as EscrowStatus,
  BUYER_REJECTED: 'DISPUTE' as EscrowStatus,
  DISPUTE_OPENED: 'DISPUTE' as EscrowStatus,
  ADMIN_RESOLVED_RELEASE: 'RELEASE_PENDING' as EscrowStatus,
  ADMIN_RESOLVED_REFUND: 'REFUND_PENDING' as EscrowStatus,
  RELEASE_EXECUTED: 'COMPLETED' as EscrowStatus,
  RELEASE_FAILED_EVENT: 'RELEASE_FAILED' as EscrowStatus,
  REFUND_EXECUTED: 'REFUNDED' as EscrowStatus,
  REFUND_FAILED_EVENT: 'REFUND_FAILED' as EscrowStatus,
  ESCROW_CANCELLED: 'CANCELLED' as EscrowStatus,
  INSPECTION_AUTO_RELEASED: 'COMPLETED' as EscrowStatus,
};

@Injectable()
export class EscrowDecisionEngine {
  private readonly logger = new Logger(EscrowDecisionEngine.name);

  evaluate(request: DecisionRequest): DecisionResult {
    const nextState = EVENT_TO_STATE[request.event];

    if (!nextState) {
      return {
        allowed: false,
        nextState: null,
        reason: `Evento desconhecido: ${request.event}`,
      };
    }

    if (request.currentStatus === nextState) {
      return {
        allowed: false,
        nextState: null,
        reason: `Estado de destino igual ao estado atual: ${request.currentStatus}`,
      };
    }

    const transitionAllowed = canTransition(request.currentStatus, nextState);
    if (!transitionAllowed) {
      return {
        allowed: false,
        nextState: null,
        reason: `Transicao invalida: ${request.currentStatus} -> ${nextState} para o evento ${request.event}`,
      };
    }

    return {
      allowed: true,
      nextState,
    };
  }

  evaluateWithActor(request: DecisionRequest): DecisionResult {
    const baseResult = this.evaluate(request);
    if (!baseResult.allowed || !baseResult.nextState) {
      return baseResult;
    }

    try {
      assertActorCanTransition({
        fromStatus: request.currentStatus,
        toStatus: baseResult.nextState,
        actorType: request.actorType,
        source: request.source,
      });
    } catch (error) {
      return {
        allowed: false,
        nextState: null,
        reason: error instanceof DomainError ? error.message : 'Actor nao autorizado para esta transicao.',
      };
    }

    return baseResult;
  }

  assertTransition(request: DecisionRequest): EscrowStatus {
    const result = this.evaluateWithActor(request);

    if (!result.allowed || !result.nextState) {
      throw new DomainError(
        'ESCROW_DECISION_DENIED',
        result.reason ?? 'Transicao de estado rejeitada pelo motor de decisao.',
        {
          escrowId: request.escrowId,
          currentStatus: request.currentStatus,
          event: request.event,
          actorType: request.actorType,
          source: request.source,
        },
      );
    }

    return result.nextState;
  }

  resolveTransitionForInstructionResult(
    instructionType: PaymentInstructionType,
    instructionStatus: PaymentInstructionStatus,
  ): EscrowEvent | null {
    if (instructionStatus === 'SUCCEEDED') {
      switch (instructionType) {
        case 'DEPOSIT':
          return 'PAYMENT_SECURED';
        case 'RELEASE':
          return 'RELEASE_EXECUTED';
        case 'REFUND':
          return 'REFUND_EXECUTED';
      }
    }

    if (instructionStatus === 'FAILED') {
      switch (instructionType) {
        case 'DEPOSIT':
          return 'PAYMENT_FAILED';
        case 'RELEASE':
          return 'RELEASE_FAILED_EVENT';
        case 'REFUND':
          return 'REFUND_FAILED_EVENT';
      }
    }

    return null;
  }
}
