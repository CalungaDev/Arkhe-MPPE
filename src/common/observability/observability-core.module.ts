import { Global, Module } from '@nestjs/common';
import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import { LoggingInterceptor } from '../interceptors/logging.interceptor';
import { TraceContextService } from './trace-context.service';
import { WorkerHeartbeatService } from './worker-heartbeat.service';

@Global()
@Module({
  providers: [TraceContextService, WorkerHeartbeatService, LoggingInterceptor, AllExceptionsFilter],
  exports: [TraceContextService, WorkerHeartbeatService, LoggingInterceptor, AllExceptionsFilter],
})
export class ObservabilityCoreModule {}
