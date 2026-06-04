import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { CurrentPartner } from '../types/current-partner.type';

export const CurrentPartnerContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CurrentPartner => {
    const request = context.switchToHttp().getRequest<{ partner: CurrentPartner }>();
    return request.partner;
  },
);
