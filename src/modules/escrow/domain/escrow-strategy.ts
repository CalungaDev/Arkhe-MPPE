import { Prisma } from '@prisma/client';

export enum EscrowStrategy {
  STANDARD = 'STANDARD',
  DIGITAL_P2P = 'DIGITAL_P2P',
  PHYSICAL_OTP = 'PHYSICAL_OTP',
  SERVICES_MILESTONE = 'SERVICES_MILESTONE',
}

export function resolveEscrowStrategyFromMetadata(metadata: Prisma.JsonValue | null): EscrowStrategy {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return EscrowStrategy.STANDARD;
  }

  const value = (metadata as Record<string, unknown>).escrowStrategy;
  if (typeof value !== 'string') {
    return EscrowStrategy.STANDARD;
  }

  const normalized = value.trim().toUpperCase();
  if (normalized === EscrowStrategy.DIGITAL_P2P) {
    return EscrowStrategy.DIGITAL_P2P;
  }
  if (normalized === EscrowStrategy.PHYSICAL_OTP) {
    return EscrowStrategy.PHYSICAL_OTP;
  }
  if (normalized === EscrowStrategy.SERVICES_MILESTONE) {
    return EscrowStrategy.SERVICES_MILESTONE;
  }

  return EscrowStrategy.STANDARD;
}
