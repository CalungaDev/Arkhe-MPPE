import { ConfigService } from '@nestjs/config';
import { SecretsProvider } from '../secrets-provider.interface';

export class HsmSecretsProvider implements SecretsProvider {
  constructor(private readonly configService: ConfigService) {}

  async getSecret(name: string): Promise<string> {
    const response = await this.callHsm('/secrets/get', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });

    const json = (await response.json()) as { value?: string };
    if (!json.value) {
      throw new Error(`HSM gateway nao retornou segredo para ${name}.`);
    }
    return json.value;
  }

  async signDigest(keyId: string, digest: Buffer): Promise<Buffer> {
    const response = await this.callHsm('/crypto/sign', {
      method: 'POST',
      body: JSON.stringify({
        keyId,
        digestBase64: digest.toString('base64'),
      }),
    });

    const json = (await response.json()) as { signatureBase64?: string };
    if (!json.signatureBase64) {
      throw new Error(`HSM gateway nao retornou assinatura para keyId=${keyId}.`);
    }

    return Buffer.from(json.signatureBase64, 'base64');
  }

  async verifySignature(keyId: string, digest: Buffer, signature: Buffer): Promise<boolean> {
    const response = await this.callHsm('/crypto/verify', {
      method: 'POST',
      body: JSON.stringify({
        keyId,
        digestBase64: digest.toString('base64'),
        signatureBase64: signature.toString('base64'),
      }),
    });

    const json = (await response.json()) as { valid?: boolean };
    return json.valid === true;
  }

  private async callHsm(path: string, init: RequestInit): Promise<Response> {
    const baseUrl = this.configService.get<string>('HSM_GATEWAY_BASE_URL');
    if (!baseUrl) {
      throw new Error('HSM_GATEWAY_BASE_URL nao configurada para HsmSecretsProvider.');
    }

    const token = this.configService.get<string>('HSM_GATEWAY_TOKEN');
    const urlBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    const url = `${urlBase}${path}`;

    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: token ? `Bearer ${token}` : '',
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      throw new Error(`HSM gateway respondeu com erro HTTP ${response.status} em ${path}.`);
    }

    return response;
  }
}
