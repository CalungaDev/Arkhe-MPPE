import { Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InboxService } from '../application/inbox.service';

@ApiTags('Webhooks')
@ApiBearerAuth('admin-bearer')
@UseGuards(AdminAuthGuard)
@Controller('admin/inbox')
export class InboxAdminController {
  constructor(private readonly inboxService: InboxService) {}

  @Get('dead-letter')
  @ApiOperation({ summary: 'Lista eventos DEAD_LETTER da inbox para operacao/admin.' })
  listDeadLetter(
    @Query('take') takeRaw?: string,
    @Query('partnerId') partnerId?: string,
  ) {
    const take = takeRaw ? Number(takeRaw) : undefined;
    return this.inboxService.listDeadLetter({
      take: Number.isFinite(take as number) ? (take as number) : undefined,
      partnerId,
    });
  }

  @Post(':id/retry')
  @ApiOperation({ summary: 'Reagenda evento DEAD_LETTER da inbox para nova tentativa.' })
  retryDeadLetter(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.inboxService.retryDeadLetter(id);
  }
}
