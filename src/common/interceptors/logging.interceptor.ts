import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { TraceContextService } from '../observability/trace-context.service';
import { buildDomainLog, buildRequestLogContext } from '../observability/observability-log.util';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  constructor(private readonly traceContextService: TraceContextService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();

    return next.handle().pipe(
      tap(() => {
        const res = context.switchToHttp().getResponse();
        const traceContext = this.traceContextService.getContext();
        const requestContext = buildRequestLogContext(req, traceContext);

        this.logger.log(
          buildDomainLog({
            operation: requestContext.operation,
            action: 'processar requisicao',
            entity: 'http_request',
            result: 'sucesso',
            reason: 'Requisicao concluida com sucesso.',
            method: requestContext.method,
            path: requestContext.path,
            statusCode: res.statusCode,
            traceId: requestContext.traceId,
            requestId: requestContext.requestId,
            partnerId: requestContext.partnerId,
            transactionId: requestContext.transactionId,
            providerCode: requestContext.providerCode,
            latencyMs: requestContext.latencyMs,
          }),
        );
      }),
    );
  }
}
