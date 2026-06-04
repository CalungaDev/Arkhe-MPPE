import { Injectable } from '@nestjs/common';
import { EscrowService } from '../escrow.service';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class ResetDeliveryOtpLockUseCase {
  constructor(private readonly escrowService: EscrowService) {}

  execute(input: {
    partnerId: string;
    transactionId: string;
    actorId: string;
    reason?: string;
    context: RequestContext;
  }) {
    return this.escrowService.resetDeliveryOtpLockByAdmin(input);
  }
}
