import { Injectable } from '@nestjs/common';
import { DisputeUseCase } from './dispute.use-case';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class ResolveDisputeUseCase {
  constructor(private readonly disputeUseCase: DisputeUseCase) {}

  execute(input: {
    partnerId: string;
    transactionId: string;
    resolution: 'RELEASE' | 'REFUND';
    idempotencyKey: string | undefined;
    providerCode?: string;
    reason?: string;
    decisionSummary: string;
    decisionEvidenceUrls?: string[];
    actorId: string;
    context: RequestContext;
  }) {
    return this.disputeUseCase.execute(input);
  }
}
