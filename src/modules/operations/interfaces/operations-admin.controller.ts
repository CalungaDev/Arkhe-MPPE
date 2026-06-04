import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';
import { OperationsMonitoringService } from '../application/operations-monitoring.service';
import { InspectionWindowQueryDto } from './dto/inspection-window-query.dto';

@ApiTags('Operations')
@ApiBearerAuth('admin-bearer')
@UseGuards(InternalOperationsAuthGuard, AdminAuthGuard)
@Controller('admin/ops')
export class OperationsAdminController {
  constructor(private readonly operationsMonitoringService: OperationsMonitoringService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Return the operational dashboard with backlog, UNKNOWN aging, reconciliation and authentication failures.' })
  getDashboard() {
    return this.operationsMonitoringService.getDashboard();
  }

  @Get('alerts')
  @ApiOperation({ summary: 'Evaluate and return current operational alerts.' })
  getAlerts() {
    return this.operationsMonitoringService.evaluateAlerts();
  }

  @Get('inspection-window')
  @ApiOperation({ summary: 'Return the escrow inspection window view with partner filtering and friendly pagination.' })
  getInspectionWindow(@Query() query: InspectionWindowQueryDto) {
    return this.operationsMonitoringService.getInspectionWindowDashboard(query);
  }
}
