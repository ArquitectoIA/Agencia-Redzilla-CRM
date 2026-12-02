import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { parseApiKey, verifyApiKeySecret, type ApiKeyScope } from './api-key.js';

export const REQUIRED_SCOPE = 'redzy:apiKeyScope';

/** Permiso que debe tener la llave para entrar a la ruta. */
export const RequireScope = (scope: ApiKeyScope) => SetMetadata(REQUIRED_SCOPE, scope);

/** Datos de la llave que quedan en la petición; nunca incluye el secreto ni su hash. */
export interface ApiKeyPrincipal {
  id: string;
  accountId: string;
  scopes: string[];
}

const LAST_USED_EVERY_MS = 60_000;
const INVALID = 'Llave de API inválida';

/**
 * Autentica /v1 con `Authorization: Bearer rzk_…`. Va con @Public() para saltar el guard JWT global;
 * este guard hace el trabajo equivalente y llena el contexto de la cuenta con rol de solo lectura,
 * así los servicios existentes filtran por accountId sin cambios.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const raw = header?.startsWith('Bearer ') ? header.slice(7) : '';
    const parsed = parseApiKey(raw);
    // Falta, mal formada, desconocida, secreto equivocado, revocada o vencida: el mismo 401.
    if (!parsed) throw new UnauthorizedException(INVALID);

    const key = await this.prisma.apiKey.findUnique({
      where: { prefix: parsed.prefix },
      select: {
        id: true,
        accountId: true,
        keyHash: true,
        scopes: true,
        revokedAt: true,
        expiresAt: true,
        lastUsedAt: true,
        account: { select: { status: true } },
      },
    });
    if (!key || !verifyApiKeySecret(parsed.secret, key.keyHash)) throw new UnauthorizedException(INVALID);
    if (key.revokedAt || (key.expiresAt && key.expiresAt.getTime() <= Date.now())) throw new UnauthorizedException(INVALID);

    if (key.account.status === 'SUSPENDED') throw new ForbiddenException('Esta cuenta está suspendida');

    const required = this.reflector.getAllAndOverride<ApiKeyScope | undefined>(REQUIRED_SCOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required && !key.scopes.includes(required)) throw new ForbiddenException('La llave no tiene permiso para este recurso');

    this.touch(key.id, key.lastUsedAt);

    const principal: ApiKeyPrincipal = { id: key.id, accountId: key.accountId, scopes: key.scopes };
    req.apiKey = principal;
    TenantContext.set({ userId: `apikey:${key.id}`, accountId: key.accountId, role: 'VIEWER', isPlatformAdmin: false });
    return true;
  }

  /** Marca el último uso como mucho una vez por minuto; un fallo aquí no debe tumbar la petición. */
  private touch(id: string, lastUsedAt: Date | null) {
    if (lastUsedAt && Date.now() - lastUsedAt.getTime() < LAST_USED_EVERY_MS) return;
    void this.prisma.apiKey.update({ where: { id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
}
