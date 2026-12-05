import { Injectable } from '@nestjs/common';

/**
 * Un módulo que depende de `users` (como `broadcasts`) pide aquí que se rechace el cambio de cargo de un miembro mientras
 * tenga algo en curso. `users` no importa a ese módulo (sin ciclos, regla 4): es el módulo quien se anota al arrancar.
 */
export interface RoleChangeGuard {
  /** El mensaje (en español) por el que NO se puede cambiar el cargo de este miembro, o `null` si sí se puede. */
  blocksRoleChange(accountId: string, userId: string): Promise<string | null>;
}

@Injectable()
export class MemberChangeGuards {
  private readonly roleGuards: RoleChangeGuard[] = [];

  registerRoleGuard(guard: RoleChangeGuard): void {
    if (!this.roleGuards.includes(guard)) this.roleGuards.push(guard);
  }

  /** El primer motivo que dé algún módulo; `null` si ninguno se opone. */
  async roleChangeBlocker(accountId: string, userId: string): Promise<string | null> {
    for (const guard of this.roleGuards) {
      const reason = await guard.blocksRoleChange(accountId, userId);
      if (reason) return reason;
    }
    return null;
  }
}
