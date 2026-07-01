import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ApiKeyStatus, AuditAction, AuditActorType, PartnerStatus } from '@prisma/client';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { isUUID } from 'class-validator';
import { SCOPES_KEY } from '../../../common/decorators/scopes.decorator';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { extractPartnerApiKeyPrefix } from '../../../common/utils/api-key.util';
import { isIpInAllowlist, normalizeIpAddress } from '../../../common/utils/ip-address.util';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { ApiKeyService } from '../services/api-key.service';
import { PartnerWebhookSecretCryptoService } from '../../../common/secrets/partner-webhook-secret-crypto.service';

type PartnerAuthenticatedRequest = Request & {
  partner?: CurrentPartner;
  rawBody?: Buffer;
};

type SignatureValidationResult = { isValid: true } | { isValid: false; reason: string };

@Injectable()
export class PartnerAuthGuard implements CanActivate {
  private readonly logger = new Logger(PartnerAuthGuard.name);
  private readonly authFailuresByIp = new Map<string, { count: number; firstFailureAtMs: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeyService: ApiKeyService,
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
    private readonly partnerWebhookSecretCryptoService: PartnerWebhookSecretCryptoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<PartnerAuthenticatedRequest>();
    const partnerId = this.getHeader(request, 'x-partner-id');
    const apiKey = this.getHeader(request, 'x-api-key');

    if (!partnerId || !apiKey) {
      this.registerPreAuthSecurityFailure({
        reason: 'CREDENCIAIS_AUSENTES',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro sao obrigatorias.');
    }

    if (!isUUID(partnerId)) {
      this.registerPreAuthSecurityFailure({
        reason: 'PARTNER_ID_INVALIDO',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    const apiKeyPrefix = extractPartnerApiKeyPrefix(apiKey);
    if (!apiKeyPrefix) {
      this.registerPreAuthSecurityFailure({
        reason: 'API_KEY_INVALIDA',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    const partner = await this.prisma.partner.findUnique({
      where: { id: partnerId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        allowedIps: true,
        signingSecret: true,
      },
    });

    if (!partner) {
      this.registerPreAuthSecurityFailure({
        reason: 'PARTNER_ID_INEXISTENTE',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    const partnerApiKey = await this.prisma.partnerApiKey.findFirst({
      where: {
        partnerId: partner.id,
        keyPrefix: apiKeyPrefix,
        status: ApiKeyStatus.ACTIVE,
      },
      select: {
        id: true,
        keyHash: true,
        scopes: true,
        notBefore: true,
        expiresAt: true,
        revokedAt: true,
        requestSignatureRequired: true,
      },
    });

    if (!partnerApiKey) {
      await this.registerAuthFailure({
        partnerId: partner.id,
        reason: 'API key nao encontrada para o parceiro informado.',
        request,
        metadata: {
          failureType: 'PARTNER_API_KEY_NOT_FOUND',
        },
      });
      this.registerPreAuthSecurityFailure({
        reason: 'TENTATIVA_QUOTA_PARTNER_INVALIDO',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    this.assertApiKeyIsWithinValidityWindow(partnerApiKey);

    if (this.getNodeEnv() === 'production' && !partnerApiKey.requestSignatureRequired) {
      await this.registerAuthFailure({
        partnerId: partner.id,
        reason: 'Chave ativa sem assinatura obrigatoria em producao.',
        request,
        metadata: {
          failureType: 'PARTNER_SIGNATURE_NOT_REQUIRED',
        },
      });

      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    const isValidApiKey = await this.apiKeyService.verify(apiKey, partnerApiKey.keyHash);
    if (!isValidApiKey) {
      await this.registerAuthFailure({
        partnerId: partner.id,
        reason: 'API key invalida para o parceiro informado.',
        request,
        metadata: {
          failureType: 'PARTNER_API_KEY_INVALID',
        },
      });
      this.registerPreAuthSecurityFailure({
        reason: 'FALHA_AUTENTICACAO_IP',
        request,
        partnerIdHeader: partnerId,
      });
      throw new UnauthorizedException('Credenciais do parceiro invalidas.');
    }

    this.assertPartnerStatusAllowed(partner.status);
    this.assertPartnerAllowlistPolicy(partner.id, partner.allowedIps, request);

    const clientIp = this.getClientIp(request);
    if (!clientIp) {
      await this.registerIpAuthFailure({
        partnerId: partner.id,
        reason: 'Nao foi possivel identificar o IP da requisicao.',
        request,
      });

      throw new ForbiddenException('Nao foi possivel identificar o IP da requisicao.');
    }

    const ipAllowed = this.isIpAllowed(partner.allowedIps, clientIp);
    if (!ipAllowed) {
      const reason = 'IP nao autorizado para este parceiro.';
      this.logger.warn(`Tentativa bloqueada por allowlist. partnerId=${partner.id} ip=${clientIp}`);

      await this.registerIpAuthFailure({
        partnerId: partner.id,
        reason,
        request,
      });

      throw new ForbiddenException(reason);
    }

    if (partnerApiKey.requestSignatureRequired) {
      const signatureValidation = await this.validatePartnerRequestSignature({
        partnerId: partner.id,
        signingSecret: partner.signingSecret,
        request,
      });

      if (!signatureValidation.isValid) {
        await this.registerAuthFailure({
          partnerId: partner.id,
          reason: signatureValidation.reason,
          request,
          metadata: {
            failureType: 'PARTNER_REQUEST_SIGNATURE',
          },
        });

        await this.emitSignatureFailureAlert(partner.id);
        throw new UnauthorizedException(signatureValidation.reason);
      }
    }

    const requiredScopes = this.reflector.getAllAndOverride<string[]>(SCOPES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    this.assertRequiredScopes(requiredScopes ?? [], partnerApiKey.scopes);

    request.partner = {
      id: partner.id,
      code: partner.code,
      name: partner.name,
      status: partner.status,
      apiKeyScopes: partnerApiKey.scopes,
      apiKeyId: partnerApiKey.id,
    };

    if (partnerId !== partner.id) {
      this.logger.error(
        `EVENTO_SEGURANCA_AUTH: x-partner-id diferente do parceiro autenticado. header=${partnerId} autenticado=${partner.id}`,
      );
    }

    this.updateApiKeyUsageAsync({
      partnerApiKeyId: partnerApiKey.id,
      ipAddress: clientIp,
    });

    return true;
  }

  private getHeader(request: Request, name: string): string | undefined {
    const value = request.headers[name];
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }

  private getClientIp(request: Request): string | undefined {
    const candidate = request.ip;
    if (!candidate) {
      return undefined;
    }
    return normalizeIpAddress(candidate);
  }

  private assertPartnerStatusAllowed(status: PartnerStatus): void {
    if (status === PartnerStatus.ACTIVE) {
      return;
    }

    if (status === PartnerStatus.SUSPENDED) {
      throw new ForbiddenException('Parceiro suspenso.');
    }

    if (status === PartnerStatus.DISABLED || String(status) === 'INACTIVE') {
      throw new ForbiddenException('Parceiro inativo.');
    }

    throw new ForbiddenException('Parceiro sem permissao para operar.');
  }

  private isIpAllowed(allowedIps: string[], clientIp: string): boolean {
    if (!allowedIps?.length) {
      return true;
    }

    return allowedIps.some((allowedIp) => isIpInAllowlist(clientIp, allowedIp));
  }

  private assertRequiredScopes(requiredScopes: string[], grantedScopes: string[]): void {
    if (!requiredScopes.length) {
      return;
    }

    const hasMissingScope = requiredScopes.some((requiredScope) => !this.hasScope(grantedScopes, requiredScope));
    if (hasMissingScope) {
      throw new ForbiddenException('Escopo insuficiente para esta operacao.');
    }
  }

  private assertApiKeyIsWithinValidityWindow(
    key: {
      id: string;
      notBefore: Date | null;
      expiresAt: Date | null;
      revokedAt: Date | null;
    },
  ): void {
    const now = new Date();

    if (key.revokedAt) {
      throw new UnauthorizedException('API key revogada para este parceiro.');
    }

    if (key.notBefore && now < key.notBefore) {
      throw new UnauthorizedException('API key ainda nao esta ativa para uso.');
    }

    if (key.expiresAt && now > key.expiresAt) {
      this.markApiKeyAsExpiredAsync(key.id);
      throw new UnauthorizedException('API key expirada para este parceiro.');
    }
  }

  private markApiKeyAsExpiredAsync(partnerApiKeyId: string): void {
    void this.prisma.partnerApiKey
      .update({
        where: {
          id: partnerApiKeyId,
        },
        data: {
          status: ApiKeyStatus.EXPIRED,
        },
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Falha ao marcar chave expirada. keyId=${partnerApiKeyId}`,
          error instanceof Error ? error.stack : undefined,
        );
      });
  }

  private updateApiKeyUsageAsync(input: { partnerApiKeyId: string; ipAddress: string }): void {
    void this.prisma.partnerApiKey
      .update({
        where: { id: input.partnerApiKeyId },
        data: {
          lastUsedAt: new Date(),
          lastUsedIp: input.ipAddress,
        },
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Falha ao atualizar ultimo uso da API key. keyId=${input.partnerApiKeyId}`,
          error instanceof Error ? error.stack : undefined,
        );
      });
  }

  private hasScope(grantedScopes: string[], requiredScope: string): boolean {
    if (grantedScopes.includes('*')) {
      return true;
    }

    const compatibleScopes = this.getCompatibleScopes(requiredScope);
    if (compatibleScopes.some((scope) => grantedScopes.includes(scope))) {
      return true;
    }

    const [resource] = requiredScope.split(':');
    return grantedScopes.includes(`${resource}:*`);
  }

  private getCompatibleScopes(requiredScope: string): string[] {
    switch (requiredScope) {
      case 'escrows:create':
        return ['escrows:create', 'escrow:write'];
      case 'escrows:read':
        return ['escrows:read', 'escrow:read'];
      case 'escrows:transition':
        return ['escrows:transition', 'escrow:write'];
      default:
        return [requiredScope];
    }
  }

  private async registerIpAuthFailure(input: {
    partnerId: string;
    reason: string;
    request: Request;
  }): Promise<void> {
    await this.registerAuthFailure({
      partnerId: input.partnerId,
      reason: input.reason,
      request: input.request,
      metadata: {
        failureType: 'IP_ALLOWLIST',
      },
    });
  }

  private async registerAuthFailure(input: {
    partnerId: string;
    reason: string;
    request: Request;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.auditService.record({
        partnerId: input.partnerId,
        action: AuditAction.PARTNER_AUTH_FAILED,
        actorType: AuditActorType.SYSTEM,
        actorId: 'partner-auth-guard',
        reason: input.reason,
        ipAddress: input.request.ip ? normalizeIpAddress(input.request.ip) : undefined,
        userAgent: this.getHeader(input.request, 'user-agent'),
        requestId: this.getHeader(input.request, 'x-request-id'),
        metadata: {
          path: input.request.path,
          method: input.request.method,
          ...(input.metadata ?? {}),
        },
      });
    } catch (error) {
      this.logger.error(
        `Falha ao registar evento de seguranca de autenticacao. partnerId=${input.partnerId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async validatePartnerRequestSignature(input: {
    partnerId: string;
    signingSecret: string | null;
    request: PartnerAuthenticatedRequest;
  }): Promise<SignatureValidationResult> {
    const timestampHeader = this.getHeaderFromCandidates(input.request, ['x-timestamp', 'x-arkhe-timestamp']);
    const nonceHeader = this.getHeaderFromCandidates(input.request, ['x-nonce', 'x-arkhe-nonce']);
    const signatureHeader = this.getHeaderFromCandidates(input.request, ['x-signature', 'x-arkhe-signature']);

    if (!timestampHeader) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: cabecalho x-timestamp e obrigatorio.',
      };
    }

    if (!nonceHeader) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: cabecalho x-nonce e obrigatorio.',
      };
    }

    if (!signatureHeader) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: cabecalho x-signature e obrigatorio.',
      };
    }

    const timestamp = timestampHeader.trim();
    const nonce = nonceHeader.trim();
    const signature = signatureHeader.trim();

    if (!nonce || nonce.length > 160) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: nonce invalido.',
      };
    }

    const parsedTimestamp = Number(timestamp);
    if (!Number.isFinite(parsedTimestamp)) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: timestamp invalido.',
      };
    }

    const timestampSeconds = parsedTimestamp > 1_000_000_000_000 ? Math.floor(parsedTimestamp / 1000) : Math.floor(parsedTimestamp);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const toleranceSeconds = this.getPartnerRequestSignatureToleranceSeconds();

    if (timestampSeconds < nowSeconds - toleranceSeconds || timestampSeconds > nowSeconds + toleranceSeconds) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: timestamp fora da janela permitida.',
      };
    }

    if (!input.signingSecret) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: signingSecret nao configurado para este parceiro.',
      };
    }

    const hmacSecret = await this.partnerWebhookSecretCryptoService.decrypt(input.signingSecret);

    const signatureMatch = this.verifyPartnerRequestSignature({
      hmacSecret,
      method: input.request.method,
      path: this.resolveCanonicalPath(input.request),
      timestamp,
      nonce,
      signature,
      rawBody: this.resolveRawBody(input.request),
    });

    if (!signatureMatch) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: HMAC invalido.',
      };
    }

    const nonceAccepted = await this.claimRequestNonce({
      partnerId: input.partnerId,
      nonce,
      timestampSeconds,
      toleranceSeconds,
    });

    if (!nonceAccepted) {
      return {
        isValid: false,
        reason: 'Falha de assinatura: nonce ja utilizado nesta janela.',
      };
    }

    return { isValid: true };
  }

  private verifyPartnerRequestSignature(input: {
    hmacSecret: string;
    method: string;
    path: string;
    timestamp: string;
    nonce: string;
    signature: string;
    rawBody: Buffer;
  }): boolean {
    const match = /^v1=([0-9a-fA-F]+)$/.exec(input.signature);
    if (!match) {
      return false;
    }

    const providedSignatureHex = match[1];
    if (providedSignatureHex.length % 2 !== 0) {
      return false;
    }

    const rawBodyHash = createHash('sha256').update(input.rawBody).digest('hex');
    const signedPayload = [
      input.method.toUpperCase(),
      input.path,
      input.timestamp,
      input.nonce,
      rawBodyHash,
    ].join('\n');

    const expectedSignatureHex = createHmac('sha256', input.hmacSecret).update(signedPayload).digest('hex');

    const receivedBuffer = Buffer.from(providedSignatureHex.toLowerCase(), 'hex');
    const expectedBuffer = Buffer.from(expectedSignatureHex, 'hex');

    if (receivedBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return timingSafeEqual(receivedBuffer, expectedBuffer);
  }

  private resolveCanonicalPath(request: PartnerAuthenticatedRequest): string {
    const candidate = request.originalUrl?.split('?')[0] ?? request.path ?? '/';
    return candidate || '/';
  }

  private resolveRawBody(request: PartnerAuthenticatedRequest): Buffer {
    if (Buffer.isBuffer(request.rawBody)) {
      return request.rawBody;
    }

    return Buffer.alloc(0);
  }

  private async claimRequestNonce(input: {
    partnerId: string;
    nonce: string;
    timestampSeconds: number;
    toleranceSeconds: number;
  }): Promise<boolean> {
    const now = new Date();
    const headerBasedExpiry = new Date((input.timestampSeconds + input.toleranceSeconds) * 1000);
    const expiresAt = headerBasedExpiry > now ? headerBasedExpiry : new Date(now.getTime() + input.toleranceSeconds * 1000);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.partnerRequestNonce.deleteMany({
          where: {
            partnerId: input.partnerId,
            nonce: input.nonce,
            expiresAt: {
              lt: now,
            },
          },
        });

        await tx.partnerRequestNonce.create({
          data: {
            partnerId: input.partnerId,
            nonce: input.nonce,
            expiresAt,
          },
        });
      });
      return true;
    } catch (error) {
      if (this.isPrismaUniqueConstraintError(error)) {
        return false;
      }

      throw error;
    }
  }

  private isPrismaUniqueConstraintError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }

    return 'code' in error && (error as { code?: string }).code === 'P2002';
  }

  private getPartnerRequestSignatureToleranceSeconds(): number {
    const configured = Number(this.configService.get<string>('PARTNER_REQUEST_SIGNATURE_TOLERANCE_SECONDS') ?? '300');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 300;
    }
    return Math.floor(configured);
  }

  private getPartnerSignatureAlertThreshold(): number {
    const configured = Number(this.configService.get<string>('PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD') ?? '10');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 10;
    }
    return Math.floor(configured);
  }

  private getPartnerSignatureAlertWindowSeconds(): number {
    const configured = Number(this.configService.get<string>('PARTNER_SIGNATURE_FAILURE_ALERT_WINDOW_SECONDS') ?? '300');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 300;
    }
    return Math.floor(configured);
  }

  private async emitSignatureFailureAlert(partnerId: string): Promise<void> {
    const threshold = this.getPartnerSignatureAlertThreshold();
    if (threshold <= 0) {
      return;
    }

    const windowSeconds = this.getPartnerSignatureAlertWindowSeconds();
    const windowStart = new Date(Date.now() - windowSeconds * 1000);

    try {
      const failures = await this.prisma.auditLog.count({
        where: {
          partnerId,
          action: AuditAction.PARTNER_AUTH_FAILED,
          createdAt: {
            gte: windowStart,
          },
          reason: {
            startsWith: 'Falha de assinatura:',
          },
        },
      });

      if (failures >= threshold && (failures === threshold || failures % threshold === 0)) {
        this.logger.error(
          `ALERTA_SEGURANCA: parceiro com falhas recorrentes de assinatura. partnerId=${partnerId} falhas=${failures} janelaSegundos=${windowSeconds}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Falha ao gerar alerta de seguranca de assinatura. partnerId=${partnerId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private registerPreAuthSecurityFailure(input: {
    reason: string;
    request: Request;
    partnerIdHeader?: string;
  }): void {
    const ip = this.getClientIp(input.request) ?? 'unknown';
    const windowSeconds = this.getPartnerAuthFailureWindowSeconds();
    const threshold = this.getPartnerAuthFailureAlertThreshold();
    const nowMs = Date.now();
    const windowStartMs = nowMs - windowSeconds * 1000;

    const current = this.authFailuresByIp.get(ip);
    if (!current || current.firstFailureAtMs < windowStartMs) {
      this.authFailuresByIp.set(ip, { count: 1, firstFailureAtMs: nowMs });
    } else {
      current.count += 1;
      this.authFailuresByIp.set(ip, current);
    }

    const snapshot = this.authFailuresByIp.get(ip);

    this.logger.warn(
      `EVENTO_SEGURANCA_AUTH: falha pre-auth detectada. reason=${input.reason} ip=${ip} partnerIdHeader=${input.partnerIdHeader ?? 'n/a'} path=${input.request.path} method=${input.request.method}`,
    );

    if (snapshot && snapshot.count >= threshold && (snapshot.count === threshold || snapshot.count % threshold === 0)) {
      this.logger.error(
        `ALERTA_SEGURANCA_AUTH: falhas de autenticacao por IP acima do limite. ip=${ip} falhas=${snapshot.count} janelaSegundos=${windowSeconds}`,
      );
    }
  }

  private getPartnerAuthFailureAlertThreshold(): number {
    // Unificado com PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD (default 20 para pre-auth)
    const configured = Number(this.configService.get<string>('PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD') ?? '20');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 20;
    }
    return Math.floor(configured);
  }

  private getPartnerAuthFailureWindowSeconds(): number {
    const configured = Number(this.configService.get<string>('PARTNER_SIGNATURE_FAILURE_ALERT_WINDOW_SECONDS') ?? '300');
    if (!Number.isFinite(configured) || configured <= 0) {
      return 300;
    }
    return Math.floor(configured);
  }

  private assertPartnerAllowlistPolicy(partnerId: string, allowedIps: string[], request: Request): void {
    if (!this.isPartnerAllowlistRequiredInProduction()) {
      return;
    }

    if (allowedIps.length > 0) {
      return;
    }

    const reason = 'Parceiro sem allowlist de IP configurada em ambiente de producao.';
    this.logger.error(`EVENTO_SEGURANCA_AUTH: ${reason} partnerId=${partnerId}`);
    void this.registerIpAuthFailure({
      partnerId,
      reason,
      request,
    });

    throw new ForbiddenException('Parceiro sem allowlist de IP valida para operar em producao.');
  }

  private isPartnerAllowlistRequiredInProduction(): boolean {
    const nodeEnv = (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
    return nodeEnv === 'production';
  }

  private getNodeEnv(): string {
    return (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
  }

  private getHeaderFromCandidates(request: Request, candidates: string[]): string | undefined {
    for (const name of candidates) {
      const value = this.getHeader(request, name);
      if (value) {
        return value;
      }
    }

    return undefined;
  }
}
