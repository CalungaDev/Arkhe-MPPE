import { AuditActorType, EscrowStatus } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';

export type EscrowTransitionSource =
  | 'PARTNER_OPERATION'
  | 'PARTNER_REQUEST_RELEASE'
  | 'PARTNER_REQUEST_REFUND'
  | 'ADMIN_OPERATION'
  | 'ADMIN_DISPUTE_RELEASE'
  | 'ADMIN_DISPUTE_REFUND'
  | 'PSP_WEBHOOK'
  | 'PAYMENT_RECONCILIATION'
  | 'SANDBOX_PSP'
  | 'SYSTEM_AUTORELEASE'
  | 'SYSTEM_OPERATION';

type AssertActorCanTransitionInput = {
  fromStatus: EscrowStatus;
  toStatus: EscrowStatus;
  actorType: AuditActorType;
  source: EscrowTransitionSource;
};

const PARTNER_OPERATION_ALLOWED_STATUSES = new Set<EscrowStatus>([
  EscrowStatus.DISPATCHED,
  EscrowStatus.DELIVERED,
  EscrowStatus.DISPUTE,
]);

const FINANCIAL_CONFIRMATION_SOURCES = new Set<EscrowTransitionSource>([
  'PSP_WEBHOOK',
  'PAYMENT_RECONCILIATION',
  'SANDBOX_PSP',
]);

export function assertActorCanTransition(input: AssertActorCanTransitionInput): void {
  if (input.actorType === AuditActorType.PARTNER) {
    assertPartnerCanTransition(input);
    return;
  }

  if (input.toStatus === EscrowStatus.RELEASE_PENDING) {
    assertReleasePendingTransitionAllowed(input);
    return;
  }

  if (input.toStatus === EscrowStatus.REFUND_PENDING) {
    assertRefundPendingTransitionAllowed(input);
    return;
  }

  if (isFinancialConfirmationStatus(input.toStatus)) {
    if (!FINANCIAL_CONFIRMATION_SOURCES.has(input.source)) {
      throw new DomainError(
        'ESCROW_TRANSITION_SOURCE_NOT_ALLOWED',
        `Origem ${input.source} nao pode confirmar financeiramente o escrow para ${input.toStatus}.`,
        {
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          actorType: input.actorType,
          source: input.source,
        },
      );
    }
  }
}

function assertPartnerCanTransition(input: AssertActorCanTransitionInput): void {
  if (isFinancialConfirmationStatus(input.toStatus)) {
    throw new DomainError(
      'ESCROW_PARTNER_CANNOT_CONFIRM_FINANCIAL_STATE',
      `Parceiro nao pode confirmar estado financeiro ${input.toStatus}.`,
      {
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        source: input.source,
      },
    );
  }

  if (input.toStatus === EscrowStatus.RELEASE_PENDING) {
    if (input.source !== 'PARTNER_REQUEST_RELEASE') {
      throw new DomainError(
        'ESCROW_PARTNER_RELEASE_REQUEST_REQUIRED',
        'Parceiro so pode iniciar RELEASE_PENDING pela rota explicita de request-release.',
        {
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          source: input.source,
        },
      );
    }
    return;
  }

  if (input.toStatus === EscrowStatus.REFUND_PENDING) {
    if (input.source !== 'PARTNER_REQUEST_REFUND') {
      throw new DomainError(
        'ESCROW_PARTNER_REFUND_REQUEST_REQUIRED',
        'Parceiro so pode iniciar REFUND_PENDING pela rota explicita de request-refund.',
        {
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          source: input.source,
        },
      );
    }
    return;
  }

  if (!PARTNER_OPERATION_ALLOWED_STATUSES.has(input.toStatus) || input.source !== 'PARTNER_OPERATION') {
    throw new DomainError(
      'ESCROW_PARTNER_TRANSITION_NOT_ALLOWED',
      `Parceiro nao pode executar transicao operacional para ${input.toStatus}.`,
      {
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        source: input.source,
      },
    );
  }
}

function assertReleasePendingTransitionAllowed(input: AssertActorCanTransitionInput): void {
  const allowedSources = new Set<EscrowTransitionSource>([
    'PARTNER_REQUEST_RELEASE',
    'ADMIN_DISPUTE_RELEASE',
    'SYSTEM_AUTORELEASE',
  ]);

  if (allowedSources.has(input.source)) {
    return;
  }

  throw new DomainError(
    'ESCROW_RELEASE_PENDING_SOURCE_NOT_ALLOWED',
    `Origem ${input.source} nao pode iniciar RELEASE_PENDING.`,
    {
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorType: input.actorType,
      source: input.source,
    },
  );
}

function assertRefundPendingTransitionAllowed(input: AssertActorCanTransitionInput): void {
  const allowedSources = new Set<EscrowTransitionSource>([
    'PARTNER_REQUEST_REFUND',
    'ADMIN_DISPUTE_REFUND',
  ]);

  if (allowedSources.has(input.source)) {
    return;
  }

  throw new DomainError(
    'ESCROW_REFUND_PENDING_SOURCE_NOT_ALLOWED',
    `Origem ${input.source} nao pode iniciar REFUND_PENDING.`,
    {
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorType: input.actorType,
      source: input.source,
    },
  );
}

function isFinancialConfirmationStatus(status: EscrowStatus): boolean {
  return (
    status === EscrowStatus.FUNDS_SECURED ||
    status === EscrowStatus.COMPLETED ||
    status === EscrowStatus.REFUNDED
  );
}
