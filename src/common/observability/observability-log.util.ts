type RequestLike = {
  method?: string;
  route?: { path?: string };
  originalUrl?: string;
  url?: string;
  path?: string;
  headers?: Record<string, string | string[] | undefined>;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  partner?: { id?: string };
};

type TraceContextLike = {
  requestId?: string;
  traceId?: string;
  startedAtMs?: number;
};

export type StructuredLogPayload = {
  operation: string;
  status: string;
  action?: string;
  entity?: string;
  result?: string;
  reason?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  traceId?: string;
  requestId?: string;
  partnerId?: string | null;
  transactionId?: string | null;
  instructionId?: string | null;
  eventId?: string | null;
  workerId?: string | null;
  providerCode?: string | null;
  latencyMs?: number;
  errorCode?: string | null;
  message?: string;
};

export function buildStructuredLog(input: StructuredLogPayload): string {
  const entries = Object.entries(input).filter(([, value]) => value !== undefined && value !== null);
  return JSON.stringify(Object.fromEntries(entries));
}

export function buildDomainLog(input: Omit<StructuredLogPayload, 'status'> & { result: string }): string {
  return buildStructuredLog({
    ...input,
    status: input.result,
    result: input.result,
  });
}

export function buildRequestLogContext(
  request: RequestLike,
  traceContext?: TraceContextLike,
): {
  operation: string;
  method: string;
  path: string;
  requestId?: string;
  traceId?: string;
  partnerId: string | null;
  transactionId: string | null;
  providerCode: string | null;
  latencyMs?: number;
} {
  const method = String(request.method ?? 'UNKNOWN').toUpperCase();
  const routePath = thisOr(request.route?.path);
  const path = routePath ?? stripQuery(thisOr(request.originalUrl) ?? thisOr(request.url) ?? thisOr(request.path) ?? '/');
  const operation = `${method} ${path}`;
  const partnerId =
    readString(request.partner?.id) ??
    readHeader(request.headers, 'x-partner-id') ??
    readString(request.params?.partnerId) ??
    readString(request.query?.partnerId) ??
    readString(request.body?.partnerId) ??
    null;
  const transactionId =
    readString(request.params?.transactionId) ??
    readString(request.params?.id) ??
    readString(request.query?.transactionId) ??
    readString(request.body?.transactionId) ??
    null;
  const providerCode =
    readString(request.params?.providerCode) ??
    readString(request.query?.providerCode) ??
    readString(request.body?.providerCode) ??
    readHeader(request.headers, 'x-provider-code') ??
    null;
  const latencyMs =
    typeof traceContext?.startedAtMs === 'number'
      ? Math.max(0, Date.now() - traceContext.startedAtMs)
      : undefined;

  return {
    operation,
    method,
    path,
    requestId: traceContext?.requestId,
    traceId: traceContext?.traceId,
    partnerId: maskIdentifier(partnerId),
    transactionId: maskIdentifier(transactionId),
    providerCode: providerCode?.trim().toUpperCase() ?? null,
    latencyMs,
  };
}

export function maskIdentifier(value: string | null | undefined): string | null {
  const normalized = readString(value);
  if (!normalized) {
    return null;
  }

  if (normalized.length <= 8) {
    return `${normalized.slice(0, 2)}***`;
  }

  return `${normalized.slice(0, 8)}...${normalized.slice(-4)}`;
}

export function resolveErrorCode(error: unknown, fallback = 'UNEXPECTED_ERROR'): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = readString((error as { code?: unknown }).code);
    if (code) {
      return code.replace(/[^A-Z0-9_]+/gi, '_').toUpperCase();
    }
  }

  if (error instanceof Error && error.name) {
    return error.name.replace(/[^A-Z0-9_]+/gi, '_').toUpperCase();
  }

  return fallback;
}

function readHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  const value = headers?.[name];
  if (Array.isArray(value)) {
    return readString(value[0]);
  }

  return readString(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function stripQuery(value: string): string {
  return value.split('?')[0] ?? value;
}

function thisOr(value: string | undefined): string | undefined {
  return readString(value);
}
