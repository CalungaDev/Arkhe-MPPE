import { EscrowStatus } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';
import { assertEscrowTransition } from './escrow-state-machine';

describe('EscrowStateMachine', () => {
  it('PENDING_DEPOSIT -> COMPLETED deve falhar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.PENDING_DEPOSIT, EscrowStatus.COMPLETED),
    ).toThrow(DomainError);
  });

  it('COMPLETED -> REFUNDED deve falhar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.COMPLETED, EscrowStatus.REFUNDED),
    ).toThrow(DomainError);
  });

  it('REFUNDED -> COMPLETED deve falhar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.REFUNDED, EscrowStatus.COMPLETED),
    ).toThrow(DomainError);
  });

  it('DELIVERED -> COMPLETED deve falhar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.DELIVERED, EscrowStatus.COMPLETED),
    ).toThrow(DomainError);
  });

  it('DELIVERED -> RELEASE_PENDING deve passar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.DELIVERED, EscrowStatus.RELEASE_PENDING),
    ).not.toThrow();
  });

  it('DISPUTE -> REFUND_PENDING deve passar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.DISPUTE, EscrowStatus.REFUND_PENDING),
    ).not.toThrow();
  });

  it('REFUND_PENDING -> REFUNDED deve passar', () => {
    expect(() =>
      assertEscrowTransition(EscrowStatus.REFUND_PENDING, EscrowStatus.REFUNDED),
    ).not.toThrow();
  });
});
