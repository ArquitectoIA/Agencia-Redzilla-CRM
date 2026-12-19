import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AccountRole } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../context/tenant-context.js';
import { PERMITIDO_BLOQUEADA, ROLES, type AuthUser } from '../decorators/auth.decorators.js';
import { ENTRADA_SIN_MOTIVO, MENSAJE_ENTRADA_SIN_MOTIVO, operadorEntroConMotivo } from '../../modules/audit/entrada-de-operador.js';
import { CUENTA_BLOQUEADA, MENSAJE_CUENTA_BLOQUEADA, estaBloqueada } from '../../modules/tenancy/cuenta-bloqueada.js';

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

    // A4 · Vencida sin pago: solo pasan las rutas marcadas (ver cuenta, pagar, desconectar). El administrador de plataforma nunca se bloquea.
    const bloqueada = !user.isPlatformAdmin && (await this.estaBloqueada(accountId));
    if (bloqueada && !this.reflector.getAllAndOverride<boolean>(PERMITIDO_BLOQUEADA, [context.getHandler(), context.getClass()])) {
      throw new ForbiddenException({ message: MENSAJE_CUENTA_BLOQUEADA, code: CUENTA_BLOQUEADA });
    }

    TenantContext.set({ userId: user.id, accountId, role, isPlatformAdmin: user.isPlatformAdmin, bloqueada });
    return true;
  }

  private async estaBloqueada(accountId: string): Promise<boolean> {
    return estaBloqueada(this.prisma, accountId);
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
      if (!exists) return null;
      // G3 · El operador que no es miembro entra a ver una cuenta solo si anotó el motivo (Empresas → Entrar): lo exige el servidor.
      if (!(await operadorEntroConMotivo(this.prisma, user.id, accountId))) {
        throw new ForbiddenException({ message: MENSAJE_ENTRADA_SIN_MOTIVO, code: ENTRADA_SIN_MOTIVO });
      }
      return 'OWNER';
    }
    // Un administrador de agencia entra a las cuentas de su agencia como ADMIN.
    const agencyAccess = await this.prisma.account.count({
      where: { id: accountId, agency: { members: { some: { userId: user.id } } } },
    });
    return agencyAccess ? 'ADMIN' : null;
  }
}
