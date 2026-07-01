import { Body, Controller, Get, Headers, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Scopes } from '../../../common/decorators/scopes.decorator';
import { Request } from 'express';
import { CurrentPartnerContext } from '../../../common/decorators/current-partner.decorator';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { PartnerAuthGuard } from '../../auth/guards/partner-auth.guard';
import { PartnerPreAuthThrottlerGuard } from '../../auth/guards/partner-preauth-throttler.guard';
import { PartnerThrottlerGuard } from '../../auth/guards/partner-throttler.guard';
import { CreateEscrowUseCase } from '../application/use-cases/create-escrow.use-case';
import { RequestRefundUseCase } from '../application/use-cases/request-refund.use-case';
import { RequestReleaseUseCase } from '../application/use-cases/request-release.use-case';
import { TransitionEscrowStatusUseCase } from '../application/use-cases/transition-escrow-status.use-case';
import { CreateEscrowDto } from './dto/create-escrow.dto';
import { MarkDeliveredDto } from './dto/mark-delivered.dto';
import { MarkDispatchedDto } from './dto/mark-dispatched.dto';
import { ReleasePaymentDto } from './dto/release-payment.dto';
import { OpenDisputeDto } from './dto/open-dispute.dto';
import { RefundPaymentDto } from './dto/refund-payment.dto';
import { toEscrowResponse } from './presenters/escrow.presenter';
import { toPaymentInstructionResponse } from './presenters/payment-instruction.presenter';
import { EscrowRepository } from '../infrastructure/escrow.repository';
import { DomainError } from '../../../common/errors/domain-error';
import { AuditActorType } from '@prisma/client';
import { EscrowStatus } from '@prisma/client';
import { PaymentInstructionResponseDto } from './dto/payment-instruction-response.dto';
import { LedgerEntryResponseDto } from './dto/ledger-entry-response.dto';
import { LedgerVerificationService } from '../../ledger/application/ledger-verification.service';

@ApiTags('Escrows')
@ApiSecurity('x-partner-id')
@ApiSecurity('x-api-key')
@ApiHeader({
  name: 'x-timestamp',
  required: false,
  description: 'Obrigatorio para API keys com assinatura HMAC ativa. Unix timestamp em segundos ou milissegundos.',
})
@ApiHeader({
  name: 'x-nonce',
  required: false,
  description: 'Obrigatorio para API keys com assinatura HMAC ativa. Valor unico por parceiro dentro da janela de tolerancia.',
})
@ApiHeader({
  name: 'x-signature',
  required: false,
  description:
    'Obrigatorio para API keys com assinatura HMAC ativa. Formato v1=<hex>, com payload METHOD\\nPATH\\nTIMESTAMP\\nNONCE\\nSHA256(rawBody).',
})
@UseGuards(PartnerPreAuthThrottlerGuard, PartnerAuthGuard, PartnerThrottlerGuard)
@Controller('escrows')
export class EscrowController {
  constructor(
    private readonly createEscrowUseCase: CreateEscrowUseCase,
    private readonly requestReleaseUseCase: RequestReleaseUseCase,
    private readonly requestRefundUseCase: RequestRefundUseCase,
    private readonly transitionEscrowStatusUseCase: TransitionEscrowStatusUseCase,
    private readonly escrowRepository: EscrowRepository,
    private readonly ledgerVerificationService: LedgerVerificationService,
  ) {}

  @Post()
  @Scopes('escrows:create')
  @ApiOperation({ summary: 'Create a new escrow with initial status PENDING_DEPOSIT.' })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Body() dto: CreateEscrowDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: Request,
  ) {
    const transaction = await this.createEscrowUseCase.execute(partner, dto, idempotencyKey, {
      ipAddress: request.ip,
      userAgent: this.getSingleHeader(request.headers['user-agent']),
      requestId: this.getSingleHeader(request.headers['x-request-id']),
    });

    return toEscrowResponse(transaction);
  }

  @Get(':id')
  @Scopes('escrows:read')
  @ApiOperation({ summary: 'Retrieve an escrow belonging to the authenticated partner.' })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  async findOne(@CurrentPartnerContext() partner: CurrentPartner, @Param('id', new ParseUUIDPipe()) id: string) {
    const transaction = await this.escrowRepository.findByIdForPartner(partner.id, id);

    if (!transaction) {
      throw new DomainError('ESCROW_NOT_FOUND', 'Transacao de escrow nao encontrada para o parceiro autenticado.');
    }

    return toEscrowResponse(transaction);
  }

  @Get(':id/payment-instructions')
  @Scopes('escrows:read')
  @ApiOperation({ summary: 'List the escrow payment instructions scoped to the authenticated partner.' })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiOkResponse({ type: PaymentInstructionResponseDto, isArray: true })
  async listPaymentInstructions(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const instructions = await this.escrowRepository.listPaymentInstructionsForPartner(partner.id, id);
    return instructions.map(toPaymentInstructionResponse);
  }

  @Get(':id/payment-instructions/:instructionId')
  @Scopes('escrows:read')
  @ApiOperation({ summary: 'Retrieve a single payment instruction belonging to the authenticated partner and escrow.' })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiOkResponse({ type: PaymentInstructionResponseDto })
  async getPaymentInstruction(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('instructionId', new ParseUUIDPipe()) instructionId: string,
  ) {
    const escrow = await this.escrowRepository.findByIdForPartner(partner.id, id);
    if (!escrow) {
      throw new NotFoundException('Transacao de escrow nao encontrada para o parceiro autenticado.');
    }

    const instruction = await this.escrowRepository.findPaymentInstructionForPartner(partner.id, id, instructionId);
    if (!instruction) {
      throw new NotFoundException('PaymentInstruction nao encontrada para o escrow e parceiro autenticados.');
    }

    return toPaymentInstructionResponse(instruction);
  }

  @Get(':id/ledger')
  @Scopes('escrows:read')
  @ApiOperation({ summary: 'List the escrow technical ledger entries for the authenticated partner.' })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiOkResponse({ type: LedgerEntryResponseDto, isArray: true })
  async listLedgerEntries(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<LedgerEntryResponseDto[]> {
    const entries = await this.escrowRepository.listLedgerEntriesForPartner(partner.id, id);
    return entries.map((entry) => ({
      id: entry.id,
      direction: entry.direction,
      accountType: entry.accountType,
      amountMinor: entry.amountMinor.toString(),
      currency: entry.currency,
      reference: entry.reference,
      ledgerHash: entry.ledgerHash,
      createdAt: entry.createdAt.toISOString(),
    }));
  }

  @Get(':id/ledger/verify')
  @Scopes('escrows:read')
  @ApiOperation({
    summary: 'Verify the hash chain integrity of the ledger for an escrow.',
    description:
      'Computes the SHA-256 hash chain for all ledger entries of the escrow and confirms that each entry links correctly to its predecessor. Returns the verification result with chain length.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        transactionId: { type: 'string' },
        isValid: { type: 'boolean' },
        totalEntries: { type: 'number' },
      },
    },
  })
  async verifyLedgerChain(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    // Authorization: ensure the transaction belongs to the authenticated partner
    const escrow = await this.escrowRepository.findByIdForPartner(partner.id, id);
    if (!escrow) {
      throw new NotFoundException('Escrow not found for the authenticated partner.');
    }

    return this.ledgerVerificationService.verifyTransaction(id);
  }

  @Post(':id/request-release')
  @Scopes('escrows:transition')
  @ApiOperation({
    summary:
      'Arkhe emits a release PaymentInstruction. The partner does not confirm COMPLETED directly; financial confirmation comes from the authorized executor.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async requestRelease(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: ReleasePaymentDto,
  ) {
    const instruction = await this.requestReleaseUseCase.execute({
      partner,
      transactionId: id,
      idempotencyKey,
      provider: dto?.provider,
      source: 'PARTNER_REQUEST_RELEASE',
    });

    return toPaymentInstructionResponse(instruction);
  }

  @Post(':id/request-refund')
  @Scopes('escrows:transition')
  @ApiOperation({
    summary:
      'Arkhe emits a refund PaymentInstruction. The partner does not confirm REFUNDED directly; financial confirmation comes from the authorized executor.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async requestRefund(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: RefundPaymentDto,
  ) {
    const instruction = await this.requestRefundUseCase.execute({
      partner,
      transactionId: id,
      idempotencyKey,
      provider: dto?.provider,
      source: 'PARTNER_REQUEST_REFUND',
    });

    return toPaymentInstructionResponse(instruction);
  }

  @Post(':id/mark-dispatched')
  @Scopes('escrows:transition')
  @ApiOperation({
    summary: 'Mark fulfillment as DISPATCHED without confirming any financial state.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  async markDispatched(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MarkDispatchedDto,
    @Req() request: Request,
  ) {
    const transaction = await this.transitionEscrowStatusUseCase.execute({
      partner,
      transactionId: id,
      toStatus: EscrowStatus.DISPATCHED,
      actorType: AuditActorType.PARTNER,
      actorId: partner.id,
      reason: dto.reason,
      source: 'PARTNER_OPERATION',
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });

    return toEscrowResponse(transaction);
  }

  @Post(':id/mark-delivered')
  @Scopes('escrows:transition')
  @ApiOperation({
    summary: 'Mark fulfillment as DELIVERED without confirming any financial state.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  async markDelivered(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MarkDeliveredDto,
    @Req() request: Request,
  ) {
    const transaction = await this.transitionEscrowStatusUseCase.execute({
      partner,
      transactionId: id,
      toStatus: EscrowStatus.DELIVERED,
      deliveryOtp: dto.deliveryOtp,
      actorType: AuditActorType.PARTNER,
      actorId: partner.id,
      reason: dto.reason,
      source: 'PARTNER_OPERATION',
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });

    return toEscrowResponse(transaction);
  }

  @Post(':id/open-dispute')
  @Scopes('escrows:transition')
  @ApiOperation({
    summary: 'Open a dispute and suspend partner-initiated financial actions until resolution.',
  })
  @ApiHeader({ name: 'x-partner-id', required: true })
  @ApiHeader({ name: 'x-api-key', required: true })
  async openDispute(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OpenDisputeDto,
    @Req() request: Request,
  ) {
    const transaction = await this.transitionEscrowStatusUseCase.execute({
      partner,
      transactionId: id,
      toStatus: EscrowStatus.DISPUTE,
      actorType: AuditActorType.PARTNER,
      actorId: partner.id,
      reason: dto.reason ?? 'Disputa aberta pelo parceiro.',
      source: 'PARTNER_OPERATION',
      auditMetadata: {
        dispute: {
          category: dto.category,
          evidenceUrls: dto.evidenceUrls ?? [],
          openedBy: 'PARTNER',
        },
      },
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });

    return toEscrowResponse(transaction);
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
