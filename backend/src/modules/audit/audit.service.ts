import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ACCIONES_DEL_EQUIPO, ENTIDADES_DE_CUENTA } from './acciones-del-equipo.js';

/** Punto de lectura de la consulta del equipo: la anotación después de la cual seguir (fecha e id). */
export interface PuntoDeLectura {
  at: Date;
  id: string;
}

export interface FiltroDelEquipo {
  cuentaId?: string;
  personaId?: string;
  acciones?: string[];
  desde?: Date;
  hasta?: Date;
  despuesDe?: PuntoDeLectura;
  take: number;
}

/** Registro de quién cambió qué y cuándo. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(action: string, entity: string, entityId?: string, diff?: Record<string, unknown>) {
    const scope = TenantContext.maybe();
    await this.prisma.auditLog.create({
      data: {
        accountId: scope?.accountId,
        actorId: scope?.userId,
        action,
        entity,
        entityId,
        diff: diff as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /**
   * Lo que se cambió en la ficha de una persona, lo más reciente primero: lo que se anotó sobre ella y los movimientos de sus
   * oportunidades en el embudo (se piden por sus ids). Solo de esa cuenta; usa el índice por entidad.
   */
  listForPerson(accountId: string, personId: string, opportunityIds: string[] = [], take = 100) {
    return this.prisma.auditLog.findMany({
      where: { accountId, OR: [{ entity: 'Person', entityId: personId }, ...(opportunityIds.length ? [{ entity: 'Opportunity', entityId: { in: opportunityIds } }] : [])] },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /**
   * Acción del equipo de la plataforma: no hay cuenta activa, solo quién la hizo. Va SIN `accountId` a propósito (G3): es del panel
   * interno y la auditoría de la cuenta (G2) filtra por `accountId`. La cuenta afectada queda en `entityId` (o en el `diff`).
   */
  async logPlatform(actorId: string, action: string, entity: string, entityId: string, _accountId?: string, diff?: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { accountId: null, actorId, action, entity, entityId, diff: diff as Prisma.InputJsonValue | undefined } });
  }

  /**
   * G3 · Lo que el equipo de Redzy hizo, lo más reciente primero. Aguanta lo viejo: sin autor, o con la cuenta solo en `entityId`.
   * Quien llama pide una anotación de más para saber si hay página siguiente.
   */
  listTeam(f: FiltroDelEquipo) {
    const y: Prisma.AuditLogWhereInput[] = [{ action: { in: f.acciones?.length ? f.acciones : ACCIONES_DEL_EQUIPO } }];
    if (f.cuentaId) y.push({ OR: [{ accountId: f.cuentaId }, { entity: { in: ENTIDADES_DE_CUENTA }, entityId: f.cuentaId }] });
    if (f.personaId) y.push({ actorId: f.personaId });
    if (f.desde || f.hasta) y.push({ createdAt: { ...(f.desde ? { gte: f.desde } : {}), ...(f.hasta ? { lte: f.hasta } : {}) } });
    if (f.despuesDe) y.push({ OR: [{ createdAt: { lt: f.despuesDe.at } }, { createdAt: f.despuesDe.at, id: { lt: f.despuesDe.id } }] });
    return this.prisma.auditLog.findMany({ where: { AND: y }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: f.take });
  }

  /** Para quien actúa sin sesión (el reloj, las colas): la cuenta y, si la hay, la persona a nombre de quien se hace. */
  async logFor(accountId: string, actorId: string | null, action: string, entity: string, entityId: string, diff?: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { accountId, actorId, action, entity, entityId, diff: diff as Prisma.InputJsonValue | undefined } });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
