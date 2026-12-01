import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AccountRole } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../context/tenant-context.js';
import { ROLES, type AuthUser } from '../decorators/auth.decorators.js';

/**
 * Resuelve la cuenta activa (encabezado X-Account-Id), comprueba que el usuario
 * pertenece a ella (o es operador/agencia dueña) y aplica los roles pedidos.
 */
@Injectable()
export class AccountGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = req.user;
    const accountId = req.headers['x-account-id'] as string | undefined;
    if (!user) return false;
    if (!accountId) throw new ForbiddenException('Elige una cuenta (falta X-Account-Id)');

    const role = await this.resolveRole(user, accountId);
    if (!role) throw new ForbiddenException('No tienes acceso a esta cuenta');

    const required = this.reflector.getAllAndOverride<AccountRole[]>(ROLES, [context.getHandler(), context.getClass()]);
    if (required?.length && !required.includes(role)) {
      throw new ForbiddenException('Tu rol no permite esta acción');
    }

    TenantContext.set({ userId: user.id, accountId, role, isPlatformAdmin: user.isPlatformAdmin });
    return true;
  }

  private async resolveRole(user: AuthUser, accountId: string): Promise<AccountRole | null> {
    const membership = await this.prisma.membership.findUnique({
      where: { accountId_userId: { accountId, userId: user.id } },
      select: { role: true, isActive: true, account: { select: { status: true } } },
    });
    if (membership?.isActive) {
      if (membership.account.status === 'SUSPENDED' && !user.isPlatformAdmin) {
        throw new ForbiddenException('Esta cuenta está suspendida. Contacta a tu agencia.');
      }
      return membership.role;
    }
    if (user.isPlatformAdmin) {
      const exists = await this.prisma.account.count({ where: { id: accountId } });
      return exists ? 'OWNER' : null;
    }
    // Un administrador de agencia entra a las cuentas de su agencia como ADMIN.
    const agencyAccess = await this.prisma.account.count({
      where: { id: accountId, agency: { members: { some: { userId: user.id } } } },
    });
    return agencyAccess ? 'ADMIN' : null;
  }
}
