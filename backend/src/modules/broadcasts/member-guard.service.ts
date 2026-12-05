import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { MemberChangeGuards, type RoleChangeGuard } from '../users/member-change-guards.js';

/**
 * R43: no se cambia el cargo de una persona mientras tenga difusiones programadas o enviándose creadas por ella (tampoco al
 * aceptar una invitación que le cambie el cargo). Quitarle el permiso, desactivarla o sacarla NO pasa por aquí: el reloj
 * cancela solo las PROGRAMADAS de esa persona con el motivo `PERMISSION`; una difusión que ya está enviándose sigue su curso
 * aunque su creador se desactive (decisión pendiente de la persona responsable).
 */
@Injectable()
export class BroadcastsMemberGuard implements RoleChangeGuard, OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guards: MemberChangeGuards,
  ) {}

  onModuleInit() {
    this.guards.registerRoleGuard(this);
  }

  /** Cuántas difusiones de esa persona, en esa cuenta, siguen programadas o enviándose. */
  activeCount(accountId: string, userId: string): Promise<number> {
    return this.prisma.broadcast.count({ where: { accountId, createdById: userId, status: { in: ['SCHEDULED', 'SENDING'] } } });
  }

  async blocksRoleChange(accountId: string, userId: string): Promise<string | null> {
    const n = await this.activeCount(accountId, userId);
    if (n === 0) return null;
    const cuantas = n === 1 ? 'tiene 1 difusión programada o enviándose' : `tiene ${n} difusiones programadas o enviándose`;
    return `No se puede cambiar el cargo de esta persona: ${cuantas}. Espera a que terminen o cancélalas desde Difusiones, y vuelve a intentarlo.`;
  }
}
