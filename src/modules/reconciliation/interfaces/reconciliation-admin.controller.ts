import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { ReconciliationService } from '../application/reconciliation.service';
import { ListReconciliationItemsQueryDto } from './dto/list-reconciliation-items.dto';
import { ListReconciliationRunsQueryDto } from './dto/list-reconciliation-runs.dto';
import { ResolveReconciliationItemDto } from './dto/resolve-reconciliation-item.dto';
import { RunReconciliationDto } from './dto/run-reconciliation.dto';

@ApiTags('Reconciliation')
@ApiBearerAuth('admin-bearer')
@UseGuards(InternalOperationsAuthGuard, AdminAuthGuard)
@Controller('admin/reconciliation')
export class ReconciliationAdminController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Post('run')
  @ApiOperation({ summary: 'Run a manual reconciliation by partner, provider and business date.' })
  run(@Body() dto: RunReconciliationDto) {
    return this.reconciliationService.runManual({
      partnerId: dto.partnerId,
      providerCode: dto.providerCode,
      businessDate: dto.businessDate ? new Date(dto.businessDate) : undefined,
    });
  }

  @Get('runs')
  @ApiOperation({ summary: 'List reconciliation runs.' })
  listRuns(@Query() query: ListReconciliationRunsQueryDto) {
    return this.reconciliationService.listRuns(query);
  }

  @Get('runs/:id')
  @ApiOperation({ summary: 'Get a reconciliation run by ID.' })
  getRun(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reconciliationService.getRun(id);
  }

  @Get('items')
  @ApiOperation({ summary: 'List reconciliation items with severity and type filters.' })
  listItems(@Query() query: ListReconciliationItemsQueryDto) {
    return this.reconciliationService.listItems(query);
  }

  @Post('items/:id/resolve')
  @ApiOperation({ summary: 'Mark a reconciliation item as resolved with an operational note.' })
  resolveItem(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResolveReconciliationItemDto,
  ) {
    return this.reconciliationService.resolveItem(id, dto.note);
  }
}
