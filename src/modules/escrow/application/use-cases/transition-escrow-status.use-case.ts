import { AuditActorType, EscrowStatus, Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { EscrowTransitionSource } from '../../domain/state-machine/escrow-transition-actor.guard';
import { EscrowTransitionService } from '../services/escrow-transition.service';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class TransitionEscrowStatusUseCase {
  constructor(private readonly escrowTransitionService: EscrowTransitionService) {}

  execute(input: {
    partner: CurrentPartner;
      transactionId: string;
      toStatus: EscrowStatus;
      deliveryOtp?: string;
      actorType: AuditActorType;
      source: EscrowTransitionSource;
      actorId?: string;
      reason?: string;
      auditMetadata?: Prisma.InputJsonValue;
    context: RequestContext;
  }) {
    return this.escrowTransitionService.transitionStatus(input);
  }
}
