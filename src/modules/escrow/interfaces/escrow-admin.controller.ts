import { Body, Controller, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AdminRoles } from '../../../common/decorators/admin-roles.decorator';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { ResetDeliveryOtpLockUseCase } from '../application/use-cases/reset-delivery-otp-lock.use-case';
import { ResolveDisputeUseCase } from '../application/use-cases/resolve-dispute.use-case';
import { ResetDeliveryOtpLockDto } from './dto/reset-delivery-otp-lock.dto';
import { ResolveDisputeDto } from './dto/resolve-dispute.dto';
import { toPaymentInstructionResponse } from './presenters/payment-instruction.presenter';

type AdminRequest = Request & { admin?: { username: string } };

@ApiTags('Admin')
@ApiBearerAuth('admin-bearer')
@UseGuards(AdminAuthGuard)
@Controller('admin/escrows')
export class EscrowAdminController {
  constructor(
    private readonly resolveDisputeUseCase: ResolveDisputeUseCase,
    private readonly resetDeliveryOtpLockUseCase: ResetDeliveryOtpLockUseCase,
  ) {}

  @Post(':id/resolve-dispute')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({ summary: 'Resolve a dispute by emitting a RELEASE or REFUND PaymentInstruction and moving the escrow into a pending financial state.' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async resolveDispute(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: ResolveDisputeDto,
    @Req() request: AdminRequest,
  ) {
    const instruction = await this.resolveDisputeUseCase.execute({
      partnerId: dto.partnerId,
      transactionId: id,
      resolution: dto.resolution,
      idempotencyKey,
      providerCode: dto.providerCode,
      reason: dto.reason,
      decisionSummary: dto.decisionSummary,
      decisionEvidenceUrls: dto.decisionEvidenceUrls,
      actorId: request.admin?.username ?? 'admin',
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });

    return toPaymentInstructionResponse(instruction);
  }

  @Post(':id/reset-delivery-otp-lock')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({ summary: 'Reset the delivery OTP lock for PHYSICAL_OTP escrows.' })
  async resetDeliveryOtpLock(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResetDeliveryOtpLockDto,
    @Req() request: AdminRequest,
  ) {
    const escrow = await this.resetDeliveryOtpLockUseCase.execute({
      partnerId: dto.partnerId,
      transactionId: id,
      actorId: request.admin?.username ?? 'admin',
      reason: dto.reason,
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });

    return {
      id: escrow.id,
      partnerId: escrow.partnerId,
      status: escrow.status,
      metadata: escrow.metadata ?? {},
    };
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
