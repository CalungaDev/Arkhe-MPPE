import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRoles } from '../../../common/decorators/admin-roles.decorator';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { PartnersService } from '../application/partners.service';
import { CreatePartnerDto } from './dto/create-partner.dto';
import { CreatePartnerApiKeyDto } from './dto/create-partner-api-key.dto';
import { RevokePartnerApiKeyDto } from './dto/revoke-partner-api-key.dto';
import { RotatePartnerWebhookSecretDto } from './dto/rotate-partner-webhook-secret.dto';

@ApiTags('Partners')
@Controller('admin/partners')
@UseGuards(AdminAuthGuard)
@ApiBearerAuth('admin-bearer')
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Post()
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Create a partner and issue the first API key.',
  })
  create(@Body() dto: CreatePartnerDto) {
    return this.partnersService.createPartner(dto);
  }

  @Post(':partnerId/api-keys')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Create a new API key for a partner with safe overlapping rotation.',
  })
  createApiKey(
    @Param('partnerId', new ParseUUIDPipe()) partnerId: string,
    @Body() dto: CreatePartnerApiKeyDto,
  ) {
    return this.partnersService.createPartnerApiKey(partnerId, dto);
  }

  @Get(':partnerId/api-keys')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN', 'AUDITOR')
  @ApiOperation({
    summary: 'List partner API key metadata without exposing the full secret.',
  })
  listApiKeys(@Param('partnerId', new ParseUUIDPipe()) partnerId: string) {
    return this.partnersService.listPartnerApiKeys(partnerId);
  }

  @Post(':partnerId/api-keys/:keyId/revoke')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Revoke a partner API key.',
  })
  revokeApiKey(
    @Param('partnerId', new ParseUUIDPipe()) partnerId: string,
    @Param('keyId', new ParseUUIDPipe()) keyId: string,
    @Body() dto: RevokePartnerApiKeyDto,
  ) {
    return this.partnersService.revokePartnerApiKey({
      partnerId,
      keyId,
      reason: dto.reason,
    });
  }

  @Post(':partnerId/webhook-secret/rotate')
  @AdminRoles('SUPER_ADMIN', 'PARTNER_ADMIN')
  @ApiOperation({
    summary: 'Rotate the partner webhook secret and return the new value only once.',
  })
  rotateWebhookSecret(
    @Param('partnerId', new ParseUUIDPipe()) partnerId: string,
    @Body() dto: RotatePartnerWebhookSecretDto,
  ) {
    return this.partnersService.rotatePartnerWebhookSecret({
      partnerId,
      reason: dto.reason,
    });
  }
}
