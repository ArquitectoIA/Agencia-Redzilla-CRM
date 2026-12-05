import { ForbiddenException, Injectable } from '@nestjs/common';
import { ADMIN_ROLES, TenantContext } from '../../common/context/tenant-context.js';
import type { AccountRole } from '../../generated/prisma/client.js';
import { UsersService } from '../users/users.service.js';

export interface BroadcastsAccess {
  /** Puede ver, crear y enviar difusiones. */
  canSend: boolean;
  /** Puede cambiar los ajustes de difusiones de la cuenta. */
  canConfigure: boolean;
}

/** La regla de abajo para un miembro ya conocido (la usa quien arranca una programada, que no tiene sesión). */
export function memberCanSend(member: { role: AccountRole; canSendBroadcasts: boolean }): boolean {
  if (ADMIN_ROLES.includes(member.role)) return true;
  if (member.role === 'VIEWER') return false;
  return member.canSendBroadcasts;
}

/**
 * Quién puede usar difusiones. Propietario y administrador, siempre; gerente y asesor, solo si se lo dieron en Equipo;
 * el observador, nunca. Se consulta en cada acción: quitar el permiso tiene efecto inmediato.
 */
@Injectable()
export class BroadcastsAccessService {
  constructor(private readonly users: UsersService) {}

  async access(): Promise<BroadcastsAccess> {
    const { accountId, userId, role } = TenantContext.current();
    if (ADMIN_ROLES.includes(role)) return { canSend: true, canConfigure: true };
    if (role === 'VIEWER') return { canSend: false, canConfigure: false };
    return { canSend: await this.users.canSendBroadcasts(accountId, userId), canConfigure: false };
  }

  async assertCanSend() {
    if (!(await this.access()).canSend) {
      throw new ForbiddenException('No tienes permiso para usar difusiones. Un propietario o administrador te lo puede dar en Ajustes → Equipo.');
    }
  }
}
