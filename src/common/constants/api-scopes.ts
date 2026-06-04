export const SUPPORTED_API_SCOPES = [
  'escrows:create',
  'escrows:read',
  'escrows:transition',
  'webhooks:read',
  'disputes:resolve',
  'admin:partners',
] as const;

export type SupportedApiScope = (typeof SUPPORTED_API_SCOPES)[number];

export const DEFAULT_PARTNER_API_SCOPES: SupportedApiScope[] = [
  'escrows:create',
  'escrows:read',
  'escrows:transition',
];
