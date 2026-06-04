import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID } from 'crypto';
import { SECRETS_PROVIDER_TOKEN } from '../../../common/secrets/secrets.constants';
import { SecretsProvider } from '../../../common/secrets/secrets-provider.interface';
import { hashApiKey, safeCompareHash } from '../../../common/utils/api-key.util';

type AdminSessionPayload = {
  sub: string;
  roles: string[];
  iat: number;
  exp: number;
  jti: string;
};

@Injectable()
export class AdminSessionService {
  constructor(
    private readonly configService: ConfigService,
    @Inject(SECRETS_PROVIDER_TOKEN) private readonly secretsProvider: SecretsProvider,
  ) {}

  async issueSession(input: { username: string; roles: string[] }): Promise<{ accessToken: string; expiresAt: Date }> {
    const now = Math.floor(Date.now() / 1000);
    const ttlSeconds = this.getSessionTtlSeconds();
    const payload: AdminSessionPayload = {
      sub: input.username,
      roles: input.roles,
      iat: now,
      exp: now + ttlSeconds,
      jti: randomUUID(),
    };

    const payloadEncoded = this.base64UrlEncode(JSON.stringify(payload));
    const signature = await this.sign(payloadEncoded);
    const accessToken = `${payloadEncoded}.${signature}`;

    return {
      accessToken,
      expiresAt: new Date(payload.exp * 1000),
    };
  }

  async verifySession(token: string): Promise<AdminSessionPayload> {
    const [payloadEncoded, signature] = token.split('.');
    if (!payloadEncoded || !signature) {
      throw new UnauthorizedException('Token administrativo invalido.');
    }

    const expectedSignature = await this.sign(payloadEncoded);
    const signaturesMatch = safeCompareHash(signature, expectedSignature);
    if (!signaturesMatch) {
      throw new UnauthorizedException('Token administrativo invalido.');
    }

    let payload: AdminSessionPayload;
    try {
      payload = JSON.parse(this.base64UrlDecode(payloadEncoded)) as AdminSessionPayload;
    } catch {
      throw new UnauthorizedException('Token administrativo invalido.');
    }

    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now) {
      throw new UnauthorizedException('Sessao administrativa expirada.');
    }

    if (!payload.sub || !Array.isArray(payload.roles)) {
      throw new UnauthorizedException('Token administrativo invalido.');
    }

    return payload;
  }

  async validateLogin(input: { username: string; password: string; mfaCode?: string }): Promise<string[]> {
    const expectedUsername = await this.resolveSecretOrConfigValue({
      secretNameKey: 'ARKHE_ADMIN_USERNAME_SECRET_NAME',
      fallbackKey: 'ADMIN_AUTH_USERNAME',
      required: true,
      missingMessage: 'Utilizador administrativo nao configurado.',
    });
    const expectedPasswordHash = await this.resolveSecretOrConfigValue({
      secretNameKey: 'ARKHE_ADMIN_PASSWORD_HASH_SECRET_NAME',
      fallbackKey: 'ADMIN_AUTH_PASSWORD_HASH',
      required: true,
      missingMessage: 'Autenticacao administrativa nao configurada.',
    });
    const pepper = await this.resolveSecretOrConfigValue({
      secretNameKey: 'ARKHE_ADMIN_PEPPER_SECRET_NAME',
      fallbackKey: 'ADMIN_AUTH_PEPPER',
      required: false,
      missingMessage: '',
    });

    if (!expectedUsername || !expectedPasswordHash) {
      throw new UnauthorizedException('Autenticacao administrativa nao configurada.');
    }

    const usernameMatches = input.username === expectedUsername;
    const providedPasswordHash = hashApiKey(input.password, pepper);
    const passwordMatches = safeCompareHash(providedPasswordHash, expectedPasswordHash);

    if (!usernameMatches || !passwordMatches) {
      throw new UnauthorizedException('Credenciais administrativas invalidas.');
    }

    const mfaRequired = (this.configService.get<string>('ADMIN_AUTH_MFA_REQUIRED') ?? 'false') === 'true';
    if (mfaRequired) {
      const expectedMfaHash = await this.resolveSecretOrConfigValue({
        secretNameKey: 'ARKHE_ADMIN_MFA_CODE_HASH_SECRET_NAME',
        fallbackKey: 'ADMIN_AUTH_MFA_CODE_HASH',
        required: true,
        missingMessage: 'MFA administrativa nao configurada.',
      });
      if (!expectedMfaHash) {
        throw new UnauthorizedException('MFA administrativa nao configurada.');
      }

      if (!input.mfaCode) {
        throw new UnauthorizedException('Codigo MFA administrativo obrigatorio.');
      }

      const providedMfaHash = hashApiKey(input.mfaCode, pepper);
      const mfaMatches = safeCompareHash(providedMfaHash, expectedMfaHash);
      if (!mfaMatches) {
        throw new UnauthorizedException('Codigo MFA administrativo invalido.');
      }
    }

    return this.getDefaultAdminRoles();
  }

  async bootstrapDevelopmentSession(): Promise<{ accessToken: string; expiresAt: Date }> {
    const nodeEnv = (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
    const sandboxToolsEnabled = (this.configService.get<string>('SANDBOX_TOOLS_ENABLED') ?? 'false').trim().toLowerCase() === 'true';

    if (nodeEnv === 'production') {
      throw new UnauthorizedException('Bootstrap administrativo indisponivel em producao.');
    }

    if (!sandboxToolsEnabled && nodeEnv !== 'development') {
      throw new UnauthorizedException('Bootstrap administrativo indisponivel neste ambiente.');
    }

    const expectedUsername = await this.resolveSecretOrConfigValue({
      secretNameKey: 'ARKHE_ADMIN_USERNAME_SECRET_NAME',
      fallbackKey: 'ADMIN_AUTH_USERNAME',
      required: true,
      missingMessage: 'Utilizador administrativo nao configurado.',
    });

    return this.issueSession({
      username: expectedUsername,
      roles: this.getDefaultAdminRoles(),
    });
  }

  private getSessionTtlSeconds(): number {
    const raw = Number(this.configService.get<string>('ADMIN_AUTH_SESSION_TTL_SECONDS') ?? '900');
    if (!Number.isFinite(raw) || raw <= 0) {
      return 900;
    }
    return Math.floor(raw);
  }

  private getDefaultAdminRoles(): string[] {
    const raw = this.configService.get<string>('ADMIN_AUTH_DEFAULT_ROLES') ?? 'SUPER_ADMIN';
    const parsed = raw
      .split(',')
      .map((entry) => entry.trim().toUpperCase())
      .filter((entry) => entry.length > 0);

    return parsed.length ? parsed : ['SUPER_ADMIN'];
  }

  private async sign(payloadEncoded: string): Promise<string> {
    const secret = await this.resolveSecretOrConfigValue({
      secretNameKey: 'ARKHE_ADMIN_TOKEN_SECRET_NAME',
      fallbackKey: 'ADMIN_AUTH_TOKEN_SECRET',
      required: true,
      missingMessage: 'Segredo de sessao administrativa nao configurado.',
    });
    if (!secret) {
      throw new UnauthorizedException('Segredo de sessao administrativa nao configurado.');
    }

    return createHmac('sha256', secret).update(payloadEncoded).digest('hex');
  }

  private base64UrlEncode(value: string): string {
    return Buffer.from(value, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  private base64UrlDecode(value: string): string {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    return Buffer.from(`${normalized}${padding}`, 'base64').toString('utf8');
  }

  private async resolveSecretOrConfigValue(input: {
    secretNameKey: string;
    fallbackKey: string;
    required: boolean;
    missingMessage: string;
  }): Promise<string> {
    const secretName = this.configService.get<string>(input.secretNameKey);
    if (secretName) {
      try {
        const value = await this.secretsProvider.getSecret(secretName);
        if (value) {
          return value;
        }
      } catch {
        // Em desenvolvimento, permite fallback para variaveis locais quando o segredo nomeado nao existe.
      }
    }

    const fallbackValue = this.configService.get<string>(input.fallbackKey);
    if (fallbackValue) {
      return fallbackValue;
    }

    if (input.required) {
      throw new UnauthorizedException(input.missingMessage);
    }

    return '';
  }
}
