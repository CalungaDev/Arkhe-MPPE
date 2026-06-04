export interface AuditSigningAdapter {
  defaultSigningKeyId: string;

  sign(input: {
    keyId: string;
    payloadHash: string;
  }): Promise<{
    signature: string;
    signingKeyId: string;
  }>;

  verify(input: {
    keyId: string;
    payloadHash: string;
    signature: string;
  }): Promise<boolean>;
}
