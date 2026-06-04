import { Injectable } from '@nestjs/common';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { RefundPaymentUseCase } from './refund-payment.use-case';
import { EscrowTransitionSource } from '../../domain/state-machine/escrow-transition-actor.guard';

@Injectable()
export class RequestRefundUseCase {
  constructor(private readonly refundPaymentUseCase: RefundPaymentUseCase) {}

  execute(input: {
    partner: CurrentPartner;
    transactionId: string;
    idempotencyKey: string | undefined;
    provider?: string;
    source?: Extract<EscrowTransitionSource, 'PARTNER_REQUEST_REFUND' | 'ADMIN_DISPUTE_REFUND'>;
  }) {
    return this.refundPaymentUseCase.execute(input);
  }
}
