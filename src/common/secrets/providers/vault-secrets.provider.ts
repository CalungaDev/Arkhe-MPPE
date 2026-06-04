import { ConfigService } from '@nestjs/config';
import { SecretsProvider } from '../secrets-provider.interface';

type VaultResponse = {
  data?: {
    data?: Record<string, unknown>;
    [key: string]: unknown;
  };
};

export class VaultSecretsProvider implements SecretsProvider {
  constructor(private readonly configService: ConfigService) {}

  async getSecret(name: string): Promise<string> {
    const path = name.trim();
    if (!path) {
      throw new Error('Nome de segredo invalido para VaultSecretsProvider.');
    }

    const response = await this.callVault(`v1/${path}`, {
      method: 'GET',
    });

    const json = (await response.json()) as VaultResponse;
    const nested = json.data?.data;

    if (nested && typeof nested.value === 'string' && nested.value.length > 0) {
      return nested.value;
    }

    if (nested) {
      const firstString = Object.values(nested).find((value) => typeof value === 'string');
      if (typeof firstString === 'string' && firstString.length > 0) {
        return firstString;
      }
    }

    throw new Error(`Segredo nao encontrado no Vault. Path=${path}`);
  }

  async signDigest(keyId: string, digest: Buffer): Promise<Buffer> {
    const transitKey = keyId.trim();
    if (!transitKey) {
      throw new Error('KeyId invalido para assinatura Vault Transit.');
    }

    const response = await this.callVault(`v1/transit/sign/${encodeURIComponent(transitKey)}`, {
      method: 'POST',
      body: JSON.stringify({
        input: digest.toString('base64'),
        prehashed: true,
      }),
    });

    const json = (await response.json()) as { data?: { signature?: string } };
    const signature = json.data?.signature;
    if (!signature) {
      throw new Error(`Vault Transit nao retornou assinatura. KeyId=${transitKey}`);
    }

    return Buffer.from(signature, 'utf8');
  }

  async verifySignature(keyId: string, digest: Buffer, signature: Buffer): Promise<boolean> {
    const transitKey = keyId.trim();
    if (!transitKey) {
      throw new Error('KeyId invalido para verificacao Vault Transit.');
    }

    const response = await this.callVault(`v1/transit/verify/${encodeURIComponent(transitKey)}`, {
      method: 'POST',
      body: JSON.stringify({
        input: digest.toString('base64'),
        signature: signature.toString('utf8'),
        prehashed: true,
      }),
    });

    const json = (await response.json()) as { data?: { valid?: boolean } };
    return json.data?.valid === true;
  }

  private async callVault(path: string, init: RequestInit): Promise<Response> {
    const vaultAddress = this.configService.get<string>('VAULT_ADDR');
    const token = this.configService.get<string>('VAULT_TOKEN');

    if (!vaultAddress || !token) {
      throw new Error('VAULT_ADDR e VAULT_TOKEN sao obrigatorios para VaultSecretsProvider.');
    }

    const base = vaultAddress.endsWith('/') ? vaultAddress.slice(0, -1) : vaultAddress;
    const url = `${base}/${path.replace(/^\//, '')}`;

    const response = await fetch(url, {
      ...init,
      headers: {
        'X-Vault-Token': token,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      throw new Error(`Vault respondeu com erro HTTP ${response.status} para ${path}.`);
    }

    return response;
  }
}
