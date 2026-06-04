import { createHash, timingSafeEqual } from 'crypto';

export function hashApiKey(apiKey: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${apiKey}`).digest('hex');
}

export function buildPartnerApiKey(input: { prefix: string; secret: string }): string {
  return `arkhe_live_${input.prefix}_${input.secret}`;
}

export function extractPartnerApiKeyPrefix(apiKey: string): string | null {
  const trimmed = apiKey.trim();
  const parts = trimmed.split('_');
  if (parts.length < 4) {
    return null;
  }

  const [namespace, tier, prefix] = parts;
  if (namespace !== 'arkhe' || tier !== 'live') {
    return null;
  }

  if (!/^[a-f0-9]{12,24}$/i.test(prefix)) {
    return null;
  }

  return prefix.toLowerCase();
}

export function safeCompareHash(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}
