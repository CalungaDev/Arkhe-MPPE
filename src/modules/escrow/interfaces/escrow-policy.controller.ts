import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Scopes } from "../../../common/decorators/scopes.decorator";
import { CurrentPartnerContext } from "../../../common/decorators/current-partner.decorator";
import { CurrentPartner } from "../../../common/types/current-partner.type";
import { PartnerAuthGuard } from "../../auth/guards/partner-auth.guard";
import { PartnerPreAuthThrottlerGuard } from "../../auth/guards/partner-preauth-throttler.guard";
import { PartnerThrottlerGuard } from "../../auth/guards/partner-throttler.guard";
import { EscrowPolicyRepository } from "../infrastructure/adapters/escrow-policy.repository";

class CreatePolicyDto {
  name: string;
  inspectionWindowHours?: number;
  autoRelease?: boolean;
  allowPartialRefund?: boolean;
  requiresProof?: boolean;
  maxDisputeDays?: number;
  refundMode?: string;
  deliveryConfirmation?: string;
}

class UpdatePolicyDto {
  name?: string;
  inspectionWindowHours?: number;
  autoRelease?: boolean;
  allowPartialRefund?: boolean;
  requiresProof?: boolean;
  maxDisputeDays?: number;
  refundMode?: string;
  deliveryConfirmation?: string;
}

@ApiTags("Escrow Policies")
@ApiSecurity("x-partner-id")
@ApiSecurity("x-api-key")
@UseGuards(PartnerPreAuthThrottlerGuard, PartnerAuthGuard, PartnerThrottlerGuard)
@Controller("escrow-policies")
export class EscrowPolicyController {
  constructor(
    private readonly escrowPolicyRepository: EscrowPolicyRepository,
  ) {}

  @Get()
  @Scopes("escrows:read")
  @ApiOperation({ summary: "List all policies for the authenticated partner." })
  @ApiHeader({ name: "x-partner-id", required: true })
  @ApiHeader({ name: "x-api-key", required: true })
  async list(@CurrentPartnerContext() partner: CurrentPartner) {
    return this.escrowPolicyRepository.findByPartnerId(partner.id);
  }

  @Get(":id")
  @Scopes("escrows:read")
  @ApiOperation({ summary: "Retrieve a single policy for the authenticated partner." })
  @ApiHeader({ name: "x-partner-id", required: true })
  @ApiHeader({ name: "x-api-key", required: true })
  async findOne(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    const policy = await this.escrowPolicyRepository.findById(id);
    if (!policy || policy.partnerId !== partner.id) {
      return null;
    }
    return policy;
  }

  @Post()
  @Scopes("escrows:transition")
  @ApiOperation({ summary: "Create a new release policy for the authenticated partner." })
  @ApiHeader({ name: "x-partner-id", required: true })
  @ApiHeader({ name: "x-api-key", required: true })
  async create(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Body() dto: CreatePolicyDto,
  ) {
    return this.escrowPolicyRepository.create({
      partnerId: partner.id,
      name: dto.name,
      inspectionWindowHours: dto.inspectionWindowHours,
      autoRelease: dto.autoRelease,
      allowPartialRefund: dto.allowPartialRefund,
      requiresProof: dto.requiresProof,
      maxDisputeDays: dto.maxDisputeDays,
      refundMode: dto.refundMode,
      deliveryConfirmation: dto.deliveryConfirmation,
    });
  }

  @Put(":id")
  @Scopes("escrows:transition")
  @ApiOperation({ summary: "Update an existing release policy." })
  @ApiHeader({ name: "x-partner-id", required: true })
  @ApiHeader({ name: "x-api-key", required: true })
  async update(
    @CurrentPartnerContext() partner: CurrentPartner,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePolicyDto,
  ) {
    const policy = await this.escrowPolicyRepository.findById(id);
    if (!policy || policy.partnerId !== partner.id) {
      return null;
    }
    return this.escrowPolicyRepository.update(id, {
      name: dto.name,
      inspectionWindowHours: dto.inspectionWindowHours,
      autoRelease: dto.autoRelease,
      allowPartialRefund: dto.allowPartialRefund,
      requiresProof: dto.requiresProof,
      maxDisputeDays: dto.maxDisputeDays,
      refundMode: dto.refundMode,
      deliveryConfirmation: dto.deliveryConfirmation,
    });
  }
}
