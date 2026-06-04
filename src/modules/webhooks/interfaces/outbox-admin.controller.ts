import { Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { OutboxService } from '../application/outbox.service';

@ApiTags('Webhooks')
@ApiBearerAuth('admin-bearer')
@UseGuards(AdminAuthGuard)
@Controller('admin/outbox')
export class OutboxAdminController {
  constructor(private readonly outboxService: OutboxService) {}

  @Get('dead-letter')
  @ApiOperation({ summary: 'Lista eventos DEAD_LETTER do outbox para operacao/admin.' })
  listDeadLetter(
    @Query('take') takeRaw?: string,
    @Query('partnerId') partnerId?: string,
  ) {
    const take = takeRaw ? Number(takeRaw) : undefined;
    return this.outboxService.listDeadLetter({
      take: Number.isFinite(take as number) ? (take as number) : undefined,
      partnerId,
    });
  }

  @Post(':id/retry')
  @ApiOperation({ summary: 'Reagenda evento DEAD_LETTER do outbox para nova tentativa.' })
  retryDeadLetter(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.outboxService.retryDeadLetter(id);
  }
}
