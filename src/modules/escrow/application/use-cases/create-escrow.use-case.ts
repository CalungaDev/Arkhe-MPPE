import { Injectable } from '@nestjs/common';
import { CurrentPartner } from '../../../../common/types/current-partner.type';
import { CreateEscrowDto } from '../../interfaces/dto/create-escrow.dto';
import { EscrowService } from '../escrow.service';

type RequestContext = {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
};

@Injectable()
export class CreateEscrowUseCase {
  constructor(private readonly escrowService: EscrowService) {}

  execute(
    partner: CurrentPartner,
    dto: CreateEscrowDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ) {
    return this.escrowService.createEscrow(partner, dto, idempotencyKey, context);
  }
}
