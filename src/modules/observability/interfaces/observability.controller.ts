import { Controller, Get, Header, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { ObservabilityService } from '../application/observability.service';
import { InternalOperationsAuthGuard } from '../../../common/guards/internal-operations-auth.guard';

@ApiTags('Observability')
@Controller('ops')
export class ObservabilityController {
  constructor(private readonly observabilityService: ObservabilityService) {}

  @Get('health/live')
  @ApiOperation({ summary: 'Simple liveness probe for process supervision.' })
  live() {
    return this.observabilityService.getLiveness();
  }

  @Get('health/ready')
  @UseGuards(InternalOperationsAuthGuard)
  @ApiHeader({ name: 'x-internal-api-key', required: true })
  @ApiOperation({ summary: 'Readiness probe with checks for database, migrations, workers and operational signals.' })
  @ApiServiceUnavailableResponse({ description: 'Readiness failed due to a critical dependency or unhealthy operational state.' })
  async ready() {
    const report = await this.observabilityService.getReadiness();
    if (!report.ready) {
      throw new ServiceUnavailableException(report);
    }

    return report;
  }

  @Get('metrics')
  @UseGuards(InternalOperationsAuthGuard)
  @ApiHeader({ name: 'x-internal-api-key', required: true })
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @ApiOperation({ summary: 'Operational metrics in Prometheus exposition format.' })
  async metrics() {
    return this.observabilityService.buildPrometheusMetrics();
  }
}
