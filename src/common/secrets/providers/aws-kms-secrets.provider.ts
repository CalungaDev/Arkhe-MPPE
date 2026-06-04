import { ConfigService } from '@nestjs/config';
import { SecretsProvider } from '../secrets-provider.interface';

export class AwsKmsSecretsProvider implements SecretsProvider {
  constructor(private readonly configService: ConfigService) {}

  async getSecret(name: string): Promise<string> {
    const secretId = name.trim();
    if (!secretId) {
      throw new Error('Nome de segredo invalido para AwsKmsSecretsProvider.');
    }

    const region = this.getAwsRegion();
    const module = await this.importAwsSecretsManagerModule();
    const client = new module.SecretsManagerClient({ region });
    const response = await client.send(new module.GetSecretValueCommand({ SecretId: secretId }));

    if (typeof response.SecretString === 'string' && response.SecretString.length > 0) {
      return response.SecretString;
    }

    if (response.SecretBinary) {
      return Buffer.from(response.SecretBinary as Uint8Array).toString('utf8');
    }

    throw new Error(`Segredo vazio retornado pelo AWS Secrets Manager. SecretId=${secretId}`);
  }

  async signDigest(keyId: string, digest: Buffer): Promise<Buffer> {
    const kmsKeyId = keyId.trim();
    if (!kmsKeyId) {
      throw new Error('KeyId invalido para assinatura KMS.');
    }

    const region = this.getAwsRegion();
    const algorithm = this.getAwsKmsAlgorithm();
    const module = await this.importAwsKmsModule();
    const client = new module.KMSClient({ region });

    const response = await client.send(
      new module.SignCommand({
        KeyId: kmsKeyId,
        Message: digest,
        MessageType: 'DIGEST',
        SigningAlgorithm: algorithm,
      }),
    );

    if (!response.Signature) {
      throw new Error(`AWS KMS nao retornou assinatura. KeyId=${kmsKeyId}`);
    }

    return Buffer.from(response.Signature as Uint8Array);
  }

  async verifySignature(keyId: string, digest: Buffer, signature: Buffer): Promise<boolean> {
    const kmsKeyId = keyId.trim();
    if (!kmsKeyId) {
      throw new Error('KeyId invalido para verificacao KMS.');
    }

    const region = this.getAwsRegion();
    const algorithm = this.getAwsKmsAlgorithm();
    const module = await this.importAwsKmsModule();
    const client = new module.KMSClient({ region });

    const response = await client.send(
      new module.VerifyCommand({
        KeyId: kmsKeyId,
        Message: digest,
        MessageType: 'DIGEST',
        Signature: signature,
        SigningAlgorithm: algorithm,
      }),
    );

    return response.SignatureValid === true;
  }

  private getAwsRegion(): string {
    const region = this.configService.get<string>('AWS_REGION') ?? this.configService.get<string>('AWS_DEFAULT_REGION');
    if (!region) {
      throw new Error('AWS_REGION nao configurada para AwsKmsSecretsProvider.');
    }
    return region;
  }

  private getAwsKmsAlgorithm(): string {
    return this.configService.get<string>('AWS_KMS_SIGNING_ALGORITHM') ?? 'RSASSA_PSS_SHA_256';
  }

  private async importAwsSecretsManagerModule(): Promise<any> {
    try {
      return await Function('return import("@aws-sdk/client-secrets-manager")')();
    } catch {
      throw new Error(
        'Dependencia AWS SDK ausente. Instale @aws-sdk/client-secrets-manager para usar AwsKmsSecretsProvider.',
      );
    }
  }

  private async importAwsKmsModule(): Promise<any> {
    try {
      return await Function('return import("@aws-sdk/client-kms")')();
    } catch {
      throw new Error('Dependencia AWS SDK ausente. Instale @aws-sdk/client-kms para usar AwsKmsSecretsProvider.');
    }
  }
}
