import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { AuditExportService } from '../application/audit-export.service';
import { ListAuditExportsQueryDto } from './dto/list-audit-exports-query.dto';
import { RunAuditExportDto } from './dto/run-audit-export.dto';

@ApiTags('Ledger')
@ApiBearerAuth('admin-bearer')
@UseGuards(InternalOperationsAuthGuard, AdminAuthGuard)
@Controller('admin/audit-exports')
export class AuditExportAdminController {
  constructor(private readonly auditExportService: AuditExportService) {}

  @Post('run')
  @ApiOperation({ summary: 'Export a local audit batch in JSONL with hash and signature.' })
  run(@Body() dto: RunAuditExportDto) {
    return this.auditExportService.runExport({ take: dto.take });
  }

  @Get()
  @ApiOperation({ summary: 'List audit export batches.' })
  list(@Query() query: ListAuditExportsQueryDto) {
    return this.auditExportService.listBatches(query.take ?? 100);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an audit export batch by ID.' })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.auditExportService.getBatch(id);
  }

  @Post(':id/verify')
  @ApiOperation({ summary: 'Verify the integrity of an exported batch.' })
  verify(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.auditExportService.verifyBatch(id);
  }
}
