import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ADMIN_ROLES_KEY } from '../../../common/decorators/admin-roles.decorator';
import { AdminSessionService } from '../services/admin-session.service';

type AdminAuthenticatedRequest = Request & {
  admin?: {
    username: string;
    roles: string[];
    sessionId: string;
    expiresAt: string;
  };
};

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly adminSessionService: AdminSessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const authorization = this.getHeader(request, 'authorization');
    if (!authorization) {
      throw new UnauthorizedException('Cabecalho Authorization obrigatorio para administracao.');
    }

    const token = this.extractBearerToken(authorization);
    if (!token) {
      throw new UnauthorizedException('Token Bearer administrativo invalido.');
    }

    const payload = await this.adminSessionService.verifySession(token);

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ADMIN_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles?.length) {
      const hasAtLeastOneRole = requiredRoles.some((role) => payload.roles.includes(role));
      if (!hasAtLeastOneRole) {
        throw new ForbiddenException('Perfil administrativo sem permissao para esta operacao.');
      }
    }

    request.admin = {
      username: payload.sub,
      roles: payload.roles,
      sessionId: payload.jti,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };

    return true;
  }

  private extractBearerToken(authorization: string): string | null {
    const [type, token] = authorization.split(' ');
    if (!type || !token || type.toLowerCase() !== 'bearer') {
      return null;
    }
    return token.trim();
  }

  private getHeader(request: Request, headerName: string): string | undefined {
    const value = request.headers[headerName];
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }
}
