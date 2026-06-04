import { Injectable } from '@nestjs/common';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { ReleasePaymentUseCase } from './release-payment.use-case';
import { EscrowTransitionSource } from '../../domain/state-machine/escrow-transition-actor.guard';

@Injectable()
export class RequestReleaseUseCase {
  constructor(private readonly releasePaymentUseCase: ReleasePaymentUseCase) {}

  execute(input: {
    partner: CurrentPartner;
    transactionId: string;
    idempotencyKey: string | undefined;
    provider?: string;
    source?: Extract<
      EscrowTransitionSource,
      'PARTNER_REQUEST_RELEASE' | 'ADMIN_DISPUTE_RELEASE' | 'SYSTEM_AUTORELEASE'
    >;
  }) {
    return this.releasePaymentUseCase.execute(input);
  }
}
