const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;

const SENSITIVE_FIELD_PATTERN =
  /\b(partnerId|transactionId|providerReference|apiKey|signature|payload)\b\s*[:=]\s*([^\s,;]+)/gi;

export function sanitizePrometheusMetrics(input: string): string {
  return input
    .replace(UUID_PATTERN, '[redacted-id]')
    .replace(SENSITIVE_FIELD_PATTERN, (_match, field: string) => `${field}=[redacted]`);
}
