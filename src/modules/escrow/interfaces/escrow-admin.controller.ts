import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AdminRoles } from '../../../common/decorators/admin-roles.decorator';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { ResetDeliveryOtpLockUseCase } from '../application/use-cases/reset-delivery-otp-lock.use-case';
import { ResolveDisputeUseCase } from '../application/use-cases/resolve-dispute.use-case';
import { ResetDeliveryOtpLockDto } from './dto/reset-delivery-otp-lock.dto';
import { ResolveDisputeDto } from './dto/resolve-dispute.dto';
import { toPaymentInstructionResponse } from './presenters/payment-instruction.presenter';
import { LedgerVerificationService } from '../../ledger/application/ledger-verification.service';

type AdminRequest = Request & { admin?: { username: string } };

@ApiTags('Admin')
@ApiBearerAuth('admin-bearer')
@UseGuards(AdminAuthGuard)
@Controller('admin/escrows')
export class EscrowAdminController {
  constructor(
    private readonly resolveDisputeUseCase: ResolveDisputeUseCase,
    private readonly resetDeliveryOtpLockUseCase: ResetDeliveryOtpLockUseCase,
    private readonly ledgerVerificationService: LedgerVerificationService,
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

  @Post('verify-ledger-chain')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Verify the hash chain integrity of ledger entries.',
    description:
      'Verifies the SHA-256 hash chain for a specific escrow (query param transactionId) or scans the N most recent transactions with ledger entries.',
  })
  async verifyLedgerChain(
    @Query('transactionId') transactionId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Math.min(Math.max(parseInt(limitRaw, 10) || 100, 1), 500) : 100;

    if (transactionId) {
      return this.ledgerVerificationService.verifyTransaction(transactionId);
    }

    return this.ledgerVerificationService.verifyRecentTransactions(limit);
  }

  @Get('verify-ledger-chain')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Verify the hash chain integrity of ledger entries.',
    description:
      'Same as POST verify-ledger-chain. Supports GET for simpler tooling integration.',
  })
  async verifyLedgerChainGet(
    @Query('transactionId') transactionId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Math.min(Math.max(parseInt(limitRaw, 10) || 100, 1), 500) : 100;

    if (transactionId) {
      return this.ledgerVerificationService.verifyTransaction(transactionId);
    }

    return this.ledgerVerificationService.verifyRecentTransactions(limit);
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
