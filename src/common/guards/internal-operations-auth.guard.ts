import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { isIpInAllowlist, normalizeIpAddress } from '../utils/ip-address.util';

@Injectable()
export class InternalOperationsAuthGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const providedKey = this.getHeader(request, 'x-internal-api-key');

    if (!providedKey) {
      throw new UnauthorizedException('Cabecalho x-internal-api-key obrigatorio para operacoes internas.');
    }

    const expectedKey = this.getExpectedKey();
    if (!expectedKey) {
      throw new UnauthorizedException('Chave interna de operacoes nao configurada.');
    }

    if (!this.isValidKey(providedKey, expectedKey)) {
      throw new UnauthorizedException('Chave interna de operacoes invalida.');
    }

    const clientIp = this.getClientIp(request);
    if (!clientIp) {
      throw new ForbiddenException('Origem da operacao interna nao identificada.');
    }

    if (!this.isIpAllowed(clientIp)) {
      throw new ForbiddenException('Origem da operacao interna nao autorizada.');
    }

    return true;
  }

  private getExpectedKey(): string {
    return (this.configService.get<string>('OPS_INTERNAL_API_KEY') ?? '').trim();
  }

  private isIpAllowed(clientIp: string): boolean {
    const allowedIps = this.getAllowlist();
    if (allowedIps.length === 0) {
      return this.getNodeEnv() !== 'production';
    }

    return allowedIps.some((entry) => isIpInAllowlist(clientIp, entry));
  }

  private getAllowlist(): string[] {
    const raw = (
      this.configService.get<string>('OPS_INTERNAL_IP_ALLOWLIST') ??
      this.configService.get<string>('OPS_INTERNAL_ALLOWED_IPS') ??
      ''
    ).trim();

    if (!raw) {
      return [];
    }

    return raw
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  private getClientIp(request: Request): string | undefined {
    const ip = request.ip?.trim();
    if (!ip) {
      return undefined;
    }

    return normalizeIpAddress(ip);
  }

  private getNodeEnv(): string {
    return (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
  }

  private isValidKey(providedKey: string, expectedKey: string): boolean {
    const providedHash = createHash('sha256').update(providedKey, 'utf8').digest();
    const expectedHash = createHash('sha256').update(expectedKey, 'utf8').digest();

    if (providedHash.length !== expectedHash.length) {
      return false;
    }

    return timingSafeEqual(providedHash, expectedHash);
  }

  private getHeader(request: Request, name: string): string | undefined {
    const value = request.headers[name];
    if (Array.isArray(value)) {
      return value[0];
    }

    return value;
  }
}
