export type ArkheWebhookEvent = {
  eventId: string;
  type: string;
  escrowId: string | null;
  status: string | null;
  timestamp: string;
  signature: string;
  data?: unknown;
};

function sortJson(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sortJson);
  if (typeof value !== 'object') return value;

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    result[key] = sortJson(record[key]);
  }
  return result;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(sortJson(value));
}

function hmacSha256Hex(secret: string, payload: string): string {
  // Node.js / Bun
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const crypto = require('crypto') as { createHmac: (alg: string, key: string) => { update: (v: string, enc: string) => any; digest: (enc: 'hex') => string } };
    return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  } catch {
    throw new Error('Ambiente sem crypto Node.js. Valide a assinatura no servidor (Node) ou implemente HMAC-SHA256 no seu runtime.');
  }
}

export function computeArkheWebhookSignature(input: {
  secret: string;
  payload: Omit<ArkheWebhookEvent, 'signature'>;
}): string {
  const canonical = canonicalJson(input.payload);
  const signatureHex = hmacSha256Hex(input.secret, canonical);
  return `v1=${signatureHex}`;
}

export function verifyArkheWebhookSignature(input: {
  secret: string;
  event: ArkheWebhookEvent;
  signatureHeader?: string;
}): boolean {
  const signature = (input.signatureHeader ?? input.event.signature ?? '').trim();
  if (!/^v1=[0-9a-fA-F]+$/.test(signature)) {
    return false;
  }

  const { signature: _ignored, ...unsigned } = input.event;
  const expected = computeArkheWebhookSignature({
    secret: input.secret,
    payload: unsigned,
  });

  return expected.toLowerCase() === signature.toLowerCase();
}

