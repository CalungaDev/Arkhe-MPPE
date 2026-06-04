import { Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';
import { Request, Response, NextFunction } from 'express';

type TraceContext = {
  requestId: string;
  traceId: string;
  spanId: string;
  traceparent: string;
  startedAtMs: number;
};

@Injectable()
export class TraceContextService {
  private readonly storage = new AsyncLocalStorage<TraceContext>();

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const startedAtMs = Date.now();
      const traceparentHeader = this.getSingleHeader(req.headers['traceparent']);
      const parsedTraceparent = this.parseTraceparent(traceparentHeader);

      const requestId = this.getSingleHeader(req.headers['x-request-id']) ?? randomUUID();
      const traceId = parsedTraceparent?.traceId ?? this.randomHex(16);
      const spanId = this.randomHex(8);
      const traceparent = `00-${traceId}-${spanId}-01`;

      const context: TraceContext = {
        requestId,
        traceId,
        spanId,
        traceparent,
        startedAtMs,
      };

      res.setHeader('x-request-id', requestId);
      res.setHeader('traceparent', traceparent);

      this.storage.run(context, () => next());
    };
  }

  getContext(): TraceContext | undefined {
    return this.storage.getStore();
  }

  private parseTraceparent(headerValue: string | undefined): { traceId: string; parentSpanId: string } | null {
    if (!headerValue) {
      return null;
    }

    const normalized = headerValue.trim().toLowerCase();
    const match = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(normalized);
    if (!match) {
      return null;
    }

    const traceId = match[2];
    const parentSpanId = match[3];
    if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) {
      return null;
    }

    return { traceId, parentSpanId };
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }

  private randomHex(byteLength: number): string {
    return randomBytes(byteLength).toString('hex');
  }
}
