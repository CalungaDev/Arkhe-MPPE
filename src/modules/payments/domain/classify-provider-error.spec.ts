import { PaymentInstructionStatus } from '@prisma/client';
import { classifyProviderError } from './classify-provider-error';

describe('classifyProviderError', () => {
  it('timeout deve resultar em UNKNOWN', () => {
    const error = Object.assign(new Error('request timed out'), { code: 'ETIMEDOUT' });
    expect(classifyProviderError(error)).toBe(PaymentInstructionStatus.UNKNOWN);
  });

  it('erro de rede deve resultar em UNKNOWN', () => {
    const error = Object.assign(new Error('network socket hang up'), { code: 'ECONNRESET' });
    expect(classifyProviderError(error)).toBe(PaymentInstructionStatus.UNKNOWN);
  });

  it('http 5xx ambiguo deve resultar em UNKNOWN', () => {
    const error = {
      status: 503,
      message: 'Service unavailable',
    };

    expect(classifyProviderError(error)).toBe(PaymentInstructionStatus.UNKNOWN);
  });

  it('falha de negocio confirmada deve resultar em FAILED', () => {
    const error = {
      code: 'INSUFFICIENT_FUNDS',
      category: 'BUSINESS',
      message: 'Insufficient funds',
    };

    expect(classifyProviderError(error)).toBe(PaymentInstructionStatus.FAILED);
  });

  it('resposta invalida/inesperada deve resultar em UNKNOWN', () => {
    const error = {
      message: 'malformed provider payload',
    };

    expect(classifyProviderError(error)).toBe(PaymentInstructionStatus.UNKNOWN);
  });
});
