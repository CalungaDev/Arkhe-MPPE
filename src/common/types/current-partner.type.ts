import { PartnerStatus } from '@prisma/client';

export type CurrentPartner = {
  id: string;
  code: string;
  name: string;
  status: PartnerStatus;
  apiKeyScopes: string[];
  apiKeyId?: string;
};
