import { sanitizePrometheusMetrics } from './prometheus-metrics.util';

describe('sanitizePrometheusMetrics', () => {
  it('deve redigir ids e campos sensiveis em texto de metricas', () => {
    const input = [
      'partnerId=7d3a1e75-3f28-4a6b-9d79-544302af0824',
      'transactionId=f47ac10b-58cc-4372-a567-0e02b2c3d479',
      'providerReference=prov-ref-123',
      'apiKey=super-secret-key',
      'payload={"email":"user@example.com"}',
    ].join('\n');

    const output = sanitizePrometheusMetrics(input);

    expect(output).not.toContain('7d3a1e75-3f28-4a6b-9d79-544302af0824');
    expect(output).not.toContain('f47ac10b-58cc-4372-a567-0e02b2c3d479');
    expect(output).toContain('partnerId=[redacted]');
    expect(output).toContain('transactionId=[redacted]');
    expect(output).toContain('providerReference=[redacted]');
    expect(output).toContain('apiKey=[redacted]');
    expect(output).toContain('payload=[redacted]');
  });
});
