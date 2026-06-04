export interface SecretsProvider {
  getSecret(name: string): Promise<string>;
  signDigest(keyId: string, digest: Buffer): Promise<Buffer>;
  verifySignature(keyId: string, digest: Buffer, signature: Buffer): Promise<boolean>;
}
