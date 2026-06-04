import { PaymentInstructionStatus } from '@prisma/client';

function extractErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return '';
  }

  return String((error as { code?: unknown }).code ?? '').toUpperCase();
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.toLowerCase();
  }

  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '').toLowerCase();
  }

  return '';
}

function extractHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') {
    return null;
  }

  if ('status' in error && Number.isFinite((error as { status?: unknown }).status as number)) {
    return Number((error as { status?: unknown }).status);
  }

  if (
    'response' in error &&
    (error as { response?: unknown }).response &&
    typeof (error as { response?: unknown }).response === 'object' &&
    'status' in ((error as { response?: { status?: unknown } }).response ?? {}) &&
    Number.isFinite(((error as { response?: { status?: unknown } }).response?.status ?? NaN) as number)
  ) {
    return Number((error as { response?: { status?: unknown } }).response?.status);
  }

  return null;
}

function isProviderBusinessFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  const category = 'category' in error ? String((error as { category?: unknown }).category ?? '') : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';

  const normalizedCode = code.toUpperCase();
  const normalizedCategory = category.toUpperCase();
  const normalizedMessage = message.toLowerCase();

  if (normalizedCategory === 'BUSINESS' || normalizedCategory === 'VALIDATION') {
    return true;
  }

  if (
    normalizedCode.startsWith('BUSINESS_') ||
    normalizedCode.startsWith('VALIDATION_') ||
    normalizedCode === 'INSUFFICIENT_FUNDS' ||
    normalizedCode === 'ACCOUNT_BLOCKED' ||
    normalizedCode === 'ACCOUNT_NOT_FOUND'
  ) {
    return true;
  }

  return (
    normalizedMessage.includes('insufficient') ||
    normalizedMessage.includes('invalid account') ||
    normalizedMessage.includes('account not found') ||
    normalizedMessage.includes('rejected') ||
    normalizedMessage.includes('declined') ||
    normalizedMessage.includes('validation') ||
    normalizedMessage.includes('business')
  );
}

function isTimeoutError(error: unknown): boolean {
  const code = extractErrorCode(error);
  const message = extractErrorMessage(error);

  return (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    code === 'ABORT_ERR' ||
    message.includes('timeout') ||
    message.includes('timed out')
  );
}

function isNetworkError(error: unknown): boolean {
  const code = extractErrorCode(error);
  const message = extractErrorMessage(error);

  if (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENOTFOUND' ||
    code === 'EPIPE' ||
    code === 'ENETUNREACH'
  ) {
    return true;
  }

  return (
    message.includes('network') ||
    message.includes('socket') ||
    message.includes('connection reset') ||
    message.includes('fetch failed')
  );
}

function isAmbiguousHttpError(error: unknown): boolean {
  const status = extractHttpStatus(error);
  if (!status) {
    return false;
  }

  return status >= 500 || status === 408 || status === 425 || status === 429;
}

export function classifyProviderError(error: unknown): PaymentInstructionStatus {
  if (isProviderBusinessFailure(error)) {
    return PaymentInstructionStatus.FAILED;
  }

  if (isTimeoutError(error)) {
    return PaymentInstructionStatus.UNKNOWN;
  }

  if (isNetworkError(error)) {
    return PaymentInstructionStatus.UNKNOWN;
  }

  if (isAmbiguousHttpError(error)) {
    return PaymentInstructionStatus.UNKNOWN;
  }

  return PaymentInstructionStatus.UNKNOWN;
}

export function resolveProviderDispatchFailureCode(error: unknown): string {
  if (isProviderBusinessFailure(error)) {
    return 'PROVIDER_DISPATCH_BUSINESS_FAILED';
  }

  if (isTimeoutError(error)) {
    return 'PROVIDER_DISPATCH_TIMEOUT';
  }

  if (isNetworkError(error)) {
    return 'PROVIDER_DISPATCH_NETWORK';
  }

  if (isAmbiguousHttpError(error)) {
    return 'PROVIDER_DISPATCH_AMBIGUOUS_HTTP';
  }

  return 'PROVIDER_DISPATCH_UNKNOWN';
}
