import { Prisma } from '@prisma/client';

type SerializableRetryOptions = {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterMs?: number;
  onRetry?: (input: { attempt: number; delayMs: number; error: Prisma.PrismaClientKnownRequestError }) => void;
  onExhausted?: (input: {
    attempts: number;
    error: Prisma.PrismaClientKnownRequestError;
  }) => void;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withSerializableRetry<T>(
  operation: () => Promise<T>,
  options?: SerializableRetryOptions,
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 5;
  const baseDelayMs = options?.baseDelayMs ?? 50;
  const maxDelayMs = options?.maxDelayMs ?? 1000;
  const jitterMs = options?.jitterMs ?? 50;

  let attempt = 0;

  while (true) {
    try {
      return await operation();
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034';

      if (!retryable || attempt >= maxRetries) {
        if (retryable && attempt >= maxRetries) {
          options?.onExhausted?.({
            attempts: attempt + 1,
            error,
          });
        }

        throw error;
      }

      const delay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
      const jitter = Math.floor(Math.random() * Math.max(1, jitterMs));
      const totalDelay = delay + jitter;

      options?.onRetry?.({
        attempt: attempt + 1,
        delayMs: totalDelay,
        error,
      });

      await sleep(totalDelay);
      attempt += 1;
    }
  }
}
