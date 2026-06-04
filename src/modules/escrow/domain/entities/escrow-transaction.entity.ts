import { EscrowStatus } from '@prisma/client';

export type EscrowTransactionEntity = {
  id: string;
  partnerId: string;
  externalReference?: string | null;
  amountMinor: bigint;
  currency: string;
  status: EscrowStatus;
  version: number;
  buyerReference: string;
  sellerReference: string;
  description?: string | null;
  createdAt: Date;
  updatedAt: Date;
};
