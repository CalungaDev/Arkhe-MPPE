import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { DomainError } from '../errors/domain-error';
import { TraceContextService } from '../observability/trace-context.service';
import { HttpErrorCounterService } from '../observability/http-error-counter.service';
import { buildDomainLog, buildRequestLogContext } from '../observability/observability-log.util';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(
    private readonly traceContextService: TraceContextService,
    private readonly httpErrorCounterService: HttpErrorCounterService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const traceContext = this.traceContextService.getContext();
    const requestId = traceContext?.requestId ?? String(request.headers['x-request-id'] ?? randomUUID());

    const mapped = this.mapException(exception);
    const requestContext = buildRequestLogContext(request, traceContext);

    const logLine = buildDomainLog({
      operation: requestContext.operation,
      action: 'processar requisicao',
      entity: 'http_request',
      result: 'falha',
      reason: mapped.message,
      method: requestContext.method,
      path: requestContext.path,
      statusCode: mapped.statusCode,
      traceId: requestContext.traceId,
      requestId,
      partnerId: requestContext.partnerId,
      transactionId: requestContext.transactionId,
      providerCode: requestContext.providerCode,
      latencyMs: requestContext.latencyMs,
      errorCode: mapped.code,
      message: mapped.message,
    });

    if (mapped.statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(logLine);
      this.httpErrorCounterService.recordError(requestId);
    } else {
      this.logger.warn(logLine);
    }

    response.status(mapped.statusCode).json({
      error: {
        code: mapped.code,
        message: mapped.message,
        requestId,
        traceId: traceContext?.traceId,
        details: mapped.details,
      },
    });
  }

  private mapException(exception: unknown): {
    statusCode: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
  } {
    if (exception instanceof DomainError) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof ConflictException) {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: exception.message,
      };
    }

    if (exception instanceof HttpException) {
      const httpPayload = this.mapHttpException(exception);

      return {
        statusCode: exception.getStatus(),
        code: httpPayload.code,
        message: httpPayload.message,
        details: httpPayload.details,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          code: 'UNIQUE_CONSTRAINT_VIOLATION',
          message: 'Ja existe um recurso em conflito.',
          details: { target: exception.meta?.target },
        };
      }

      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: `PRISMA_${exception.code}`,
        message: 'Falha na requisicao ao banco de dados.',
        details: {
          meta: (exception.meta as Record<string, unknown> | undefined) ?? {},
        },
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Erro inesperado no servidor.',
    };
  }

  private mapHttpException(exception: HttpException): {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  } {
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return {
        code: exception.name.toUpperCase(),
        message: response,
      };
    }

    if (!response || typeof response !== 'object') {
      return {
        code: exception.name.toUpperCase(),
        message: exception.message,
      };
    }

    const payload = response as {
      statusCode?: number;
      error?: string;
      message?: string | string[] | Record<string, unknown>;
      [key: string]: unknown;
    };

    const code = this.toErrorCode(payload.error ?? exception.name);
    const details: Record<string, unknown> = {};

    if (Array.isArray(payload.message)) {
      details.validationErrors = payload.message;
    } else if (payload.message && typeof payload.message === 'object') {
      details.validationPayload = payload.message;
    }

    if (payload.error) {
      details.error = payload.error;
    }

    const additionalDetails = Object.entries(payload).filter(
      ([key]) => key !== 'statusCode' && key !== 'error' && key !== 'message',
    );

    if (additionalDetails.length > 0) {
      details.meta = Object.fromEntries(additionalDetails);
    }

    if (typeof payload.message === 'string') {
      return {
        code,
        message: payload.message,
        details: Object.keys(details).length > 0 ? details : undefined,
      };
    }

    if (Array.isArray(payload.message)) {
      return {
        code,
        message: 'Falha de validacao dos dados enviados.',
        details: Object.keys(details).length > 0 ? details : undefined,
      };
    }

    return {
      code,
      message: exception.message,
      details: Object.keys(details).length > 0 ? details : undefined,
    };
  }

  private toErrorCode(value: unknown): string {
    const normalized = String(value ?? 'HTTP_EXCEPTION')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase();

    return normalized || 'HTTP_EXCEPTION';
  }
}
