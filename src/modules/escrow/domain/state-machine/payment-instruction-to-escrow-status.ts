import { EscrowStatus, PaymentInstructionType } from '@prisma/client';
import { DomainError } from '../../../../common/errors/domain-error';

export function mapInstructionToEscrowStatus(type: PaymentInstructionType): EscrowStatus {
  switch (type) {
    case PaymentInstructionType.DEPOSIT:
      return EscrowStatus.FUNDS_SECURED;
    case PaymentInstructionType.RELEASE:
      return EscrowStatus.COMPLETED;
    case PaymentInstructionType.REFUND:
      return EscrowStatus.REFUNDED;
    default:
      throw new DomainError(
        'PAYMENT_INSTRUCTION_TYPE_NOT_SUPPORTED',
        `Tipo de instrucao nao suportado para transicao de escrow: ${type}.`,
      );
  }
}
