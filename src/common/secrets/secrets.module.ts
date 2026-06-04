import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SECRETS_PROVIDER_TOKEN } from './secrets.constants';
import { AwsKmsSecretsProvider } from './providers/aws-kms-secrets.provider';
import { HsmSecretsProvider } from './providers/hsm-secrets.provider';
import { LocalSecretsProvider } from './providers/local-secrets.provider';
import { PartnerWebhookSecretCryptoService } from './partner-webhook-secret-crypto.service';
import { VaultSecretsProvider } from './providers/vault-secrets.provider';
import { SecretsProvider } from './secrets-provider.interface';

@Global()
@Module({
  providers: [
    {
      provide: SECRETS_PROVIDER_TOKEN,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): SecretsProvider => {
        const nodeEnv = (configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
        const mode = (configService.get<string>('SECRETS_PROVIDER') ?? 'local').trim().toLowerCase();
        const allowLocalInProduction =
          (configService.get<string>('ALLOW_LOCAL_SECRETS_IN_PRODUCTION') ?? 'false').trim().toLowerCase() === 'true';

        if (nodeEnv === 'production' && mode === 'local' && !allowLocalInProduction) {
          throw new Error(
            'SECRETS_PROVIDER=local nao permitido em producao sem ALLOW_LOCAL_SECRETS_IN_PRODUCTION=true.',
          );
        }

        switch (mode) {
          case 'local':
            return new LocalSecretsProvider(configService);
          case 'aws-kms':
            return new AwsKmsSecretsProvider(configService);
          case 'vault':
            return new VaultSecretsProvider(configService);
          case 'hsm':
            return new HsmSecretsProvider(configService);
          default:
            throw new Error(
              `SECRETS_PROVIDER invalido: ${mode}. Valores suportados: local, aws-kms, vault, hsm.`,
            );
        }
      },
    },
    PartnerWebhookSecretCryptoService,
  ],
  exports: [SECRETS_PROVIDER_TOKEN, PartnerWebhookSecretCryptoService],
})
export class SecretsModule {}
