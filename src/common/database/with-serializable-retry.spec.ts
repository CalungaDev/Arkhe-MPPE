import { Prisma } from '@prisma/client';
import { withSerializableRetry } from './with-serializable-retry';

function buildPrismaError(code: string, message = 'erro prisma'): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: 'test',
  });
}

describe('withSerializableRetry', () => {
  it('deve fazer retry quando receber P2034 e concluir com sucesso', async () => {
    let attempts = 0;

    const onRetry = jest.fn();
    const result = await withSerializableRetry(
      async () => {
        attempts += 1;

        if (attempts < 3) {
          throw buildPrismaError('P2034');
        }

        return 'ok';
      },
      {
        baseDelayMs: 1,
        maxDelayMs: 2,
        jitterMs: 1,
        onRetry,
      },
    );

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('nao deve fazer retry para erro nao-retryable', async () => {
    const operation = jest.fn(async () => {
      throw buildPrismaError('P2002');
    });

    await expect(
      withSerializableRetry(operation, {
        baseDelayMs: 1,
        maxDelayMs: 2,
        jitterMs: 1,
      }),
    ).rejects.toMatchObject({
      code: 'P2002',
    });

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('deve chamar onExhausted quando retries esgotarem', async () => {
    const onExhausted = jest.fn();

    await expect(
      withSerializableRetry(
        async () => {
          throw buildPrismaError('P2034');
        },
        {
          maxRetries: 2,
          baseDelayMs: 1,
          maxDelayMs: 1,
          jitterMs: 1,
          onExhausted,
        },
      ),
    ).rejects.toMatchObject({
      code: 'P2034',
    });

    expect(onExhausted).toHaveBeenCalledTimes(1);
    expect(onExhausted.mock.calls[0][0].attempts).toBe(3);
  });
});
