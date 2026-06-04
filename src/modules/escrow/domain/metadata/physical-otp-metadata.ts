type JsonObject = Record<string, unknown>;

export type PhysicalOtpMetadataSnapshot = {
  raw: JsonObject;
  expectedHash: string;
  expectedPlain: string;
  maxAttempts: number;
  attemptCount: number;
  lockedAt: string | null;
  expiresAt: string | null;
};

export function asJsonObject(value: unknown): JsonObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as JsonObject;
}

export function readPhysicalOtpMetadata(metadata: unknown): PhysicalOtpMetadataSnapshot | null {
  const objectMetadata = asJsonObject(metadata);
  if (!objectMetadata) {
    return null;
  }

  const expectedHash = typeof objectMetadata.deliveryOtpHash === 'string' ? objectMetadata.deliveryOtpHash.trim() : '';
  const expectedPlain = typeof objectMetadata.deliveryOtpCode === 'string' ? objectMetadata.deliveryOtpCode.trim() : '';
  const maxAttemptsRaw = Number(objectMetadata.deliveryOtpMaxAttempts ?? 3);
  const maxAttempts = Number.isFinite(maxAttemptsRaw) && maxAttemptsRaw > 0 ? Math.floor(maxAttemptsRaw) : 3;
  const attemptCountRaw = Number(objectMetadata.deliveryOtpAttemptCount ?? 0);
  const attemptCount = Number.isFinite(attemptCountRaw) && attemptCountRaw >= 0 ? Math.floor(attemptCountRaw) : 0;
  const lockedAt = typeof objectMetadata.deliveryOtpLockedAt === 'string' ? objectMetadata.deliveryOtpLockedAt : null;
  const expiresAt = typeof objectMetadata.deliveryOtpExpiresAt === 'string' ? objectMetadata.deliveryOtpExpiresAt : null;

  return {
    raw: objectMetadata,
    expectedHash,
    expectedPlain,
    maxAttempts,
    attemptCount,
    lockedAt,
    expiresAt,
  };
}
