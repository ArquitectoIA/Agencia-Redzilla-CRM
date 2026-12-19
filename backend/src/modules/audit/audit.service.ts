import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ACCIONES_DEL_EQUIPO, ENTIDADES_DE_CUENTA } from './acciones-del-equipo.js';
import { categoriaDe, describirAccion, excluidosDe, prefijosDe, type Detalle } from './audit-describe.js';

/** Quién actuó: una persona, la IA de la cuenta, Redzy (aprobado por una persona), un flujo o el reloj, o el equipo de la plataforma. */
export type ActorKind = 'USER' | 'AI' | 'REDZY' | 'AUTOMATION' | 'PLATFORM';
/** De dónde viene una acción que no hizo una persona a mano: el tipo y, si lo hay, el flujo o la difusión que la originó. */
export type AuditOrigin = { kind: ActorKind; sourceId?: string; sourceName?: string };

export type AuditFilters = { actorId?: string; kind?: ActorKind; type?: string; from?: Date; to?: Date; cursor?: string; take?: number };
export type AuditItem = {
  id: string;
  at: string;
  action: string;
  category: string;
  text: string;
  detail: Detalle[];
  object: { type: string; id: string | null };
  actor: { kind: ActorKind; id: string | null; name: string; approvedBy?: string };
  source: { id: string; name: string } | null;
};

const NOMBRE_FIJO: Record<string, string> = { AI: 'La IA', REDZY: 'Redzy', AUTOMATION: 'Automático' };
const ENTIDAD: Record<string, string> = {
  Person: 'contacto',
  Opportunity: 'venta',
  Stage: 'etapa',
  Pipeline: 'embudo',
  Broadcast: 'difusión',
  ChannelConnection: 'canal',
  MessageTemplate: 'plantilla',
  Automation: 'flujo',
  Sequence: 'secuencia',
  Redzy: 'redzy',
};
const codificar = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
const decodificar = (c: string): { at: Date; id: string } | null => {
  try {
    const [iso, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
    const at = new Date(iso);
    return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
  } catch {
    return null;
  }
};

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

  async log(action: string, entity: string, entityId?: string, diff?: Record<string, unknown>, origin?: AuditOrigin) {
    const scope = TenantContext.maybe();
    await this.prisma.auditLog.create({
      data: {
        accountId: scope?.accountId,
        actorId: scope?.userId,
        action,
        entity,
        entityId,
        diff: diff as Prisma.InputJsonValue | undefined,
        actorKind: origin?.kind ?? (scope?.userId ? 'USER' : 'AUTOMATION'),
        sourceId: origin?.sourceId,
        sourceName: origin?.sourceName,
      },
    });
  }

  /**
   * G2 · La auditoría de toda la cuenta, lo más reciente primero, por páginas. Siempre de esa cuenta y sin lo del equipo de la
   * plataforma (eso es de G3). Devuelve frases ya hechas: el `diff` guardado no sale del servidor.
   */
  async listForAccount(accountId: string, f: AuditFilters): Promise<{ items: AuditItem[]; nextCursor: string | null }> {
    const take = Math.min(Math.max(f.take ?? 30, 1), 100);
    // G3: lo que hace el equipo de Redzy es del panel interno; las anotaciones viejas traen cuenta y no deben verse aquí.
    const and: Prisma.AuditLogWhereInput[] = [{ NOT: { action: { in: ACCIONES_DEL_EQUIPO } } }];
    const prefijos = f.type ? prefijosDe(f.type) : null;
    if (prefijos) {
      and.push({ OR: prefijos.map((p) => ({ action: { startsWith: p } })) });
      const fuera = excluidosDe(f.type!).filter((p) => !prefijos.includes(p));
      if (fuera.length) and.push({ NOT: { OR: fuera.map((p) => ({ action: { startsWith: p } })) } });
    }
    const cur = f.cursor ? decodificar(f.cursor) : null;
    if (cur) and.push({ OR: [{ createdAt: { lt: cur.at } }, { createdAt: cur.at, id: { lt: cur.id } }] });
    const where: Prisma.AuditLogWhereInput = {
      accountId,
      actorKind: f.kind ? f.kind : { not: 'PLATFORM' },
      ...(f.actorId ? { actorId: f.actorId } : {}),
      ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
      ...(and.length ? { AND: and } : {}),
    };
    const filas = await this.prisma.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: take + 1 });
    const pagina = filas.slice(0, take);
    const ids = [...new Set(pagina.map((r) => r.actorId).filter((x): x is string => !!x))];
    const nombres = new Map<string, string>(
      ids.length ? (await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name] as [string, string]) : [],
    );
    const items = pagina.map((r): AuditItem => {
      const kind = (r.actorKind as ActorKind) ?? 'USER';
      const quien = r.actorId ? (nombres.get(r.actorId) ?? 'Alguien del equipo') : null;
      const d = describirAccion(r.action, r.diff);
      return {
        id: r.id,
        at: r.createdAt.toISOString(),
        action: r.action,
        category: categoriaDe(r.action),
        text: d.texto,
        detail: d.detalle,
        object: { type: ENTIDAD[r.entity] ?? 'otro', id: r.entityId },
        actor:
          kind === 'USER'
            ? { kind, id: r.actorId, name: quien ?? 'Alguien del equipo' }
            : { kind, id: r.actorId, name: NOMBRE_FIJO[kind] ?? 'Automático', ...(kind === 'REDZY' && quien ? { approvedBy: quien } : {}) },
        source: r.sourceId ? { id: r.sourceId, name: r.sourceName ?? 'Un flujo que ya no existe' } : null,
      };
    });
    const ultimo = pagina.at(-1);
    return { items, nextCursor: filas.length > take && ultimo ? codificar(ultimo.createdAt, ultimo.id) : null };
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
    await this.prisma.auditLog.create({ data: { accountId: null, actorId, action, entity, entityId, diff: diff as Prisma.InputJsonValue | undefined, actorKind: 'PLATFORM' } });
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
  async logFor(accountId: string, actorId: string | null, action: string, entity: string, entityId: string, diff?: Record<string, unknown>, origin?: AuditOrigin) {
    await this.prisma.auditLog.create({
      data: {
        accountId,
        actorId,
        action,
        entity,
        entityId,
        diff: diff as Prisma.InputJsonValue | undefined,
        actorKind: origin?.kind ?? (actorId ? 'USER' : 'AUTOMATION'),
        sourceId: origin?.sourceId,
        sourceName: origin?.sourceName,
      },
    });
  }
}
