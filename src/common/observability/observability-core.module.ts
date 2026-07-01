import { Global, Module } from '@nestjs/common';
import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import { LoggingInterceptor } from '../interceptors/logging.interceptor';
import { TraceContextService } from './trace-context.service';
import { WorkerHeartbeatService } from './worker-heartbeat.service';
import { HttpErrorCounterService } from './http-error-counter.service';

@Global()
@Module({
  providers: [TraceContextService, WorkerHeartbeatService, HttpErrorCounterService, LoggingInterceptor, AllExceptionsFilter],
  exports: [TraceContextService, WorkerHeartbeatService, HttpErrorCounterService, LoggingInterceptor, AllExceptionsFilter],
})
export class ObservabilityCoreModule {}
