import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import {
  DIAS_CONTACTO_ACTIVO,
  ETIQUETA,
  LIMIT_KEYS,
  LIMITE_AL_80,
  TOPES_POR_DEFECTO,
  nivelDeUso,
  type LimiteAl80Evento,
  type LimitKey,
  type NivelDeUso,
} from './plan-limits.constants.js';

export interface UsoDeLimite {
  key: LimitKey;
  used: number;
  max: number;
  percent: number;
  level: NivelDeUso;
}
export interface UsoDelPlan {
  plan: string;
  limits: UsoDeLimite[];
}

/**
 * A5 · Topes del plan. Cuenta el uso de la cuenta (solo lectura sobre las tablas de números, personas y contactos),
 * impide agregar más allá del tope y avisa una sola vez al llegar al 80 %. Nunca quita nada: una cuenta que ya pasó
 * un tope conserva todo y solo no puede agregar más. Los topes salen de `PlanLimit`, la tabla que edita A6.
 */
@Injectable()
export class PlanLimitsService {
  private readonly logger = new Logger(PlanLimitsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /** Los tres topes del plan de la cuenta. */
  async topes(accountId: string): Promise<{ plan: string; max: Record<LimitKey, number> }> {
    const acc = await this.prisma.account.findUnique({ where: { id: accountId }, select: { plan: true } });
    const plan = acc?.plan ?? 'Básico';
    const row = await this.prisma.planLimit.findUnique({ where: { plan } });
    return {
      plan,
      max: {
        channels: row?.maxChannels ?? TOPES_POR_DEFECTO.maxChannels,
        users: row?.maxUsers ?? TOPES_POR_DEFECTO.maxUsers,
        contacts: row?.maxActiveContacts ?? TOPES_POR_DEFECTO.maxActiveContacts,
      },
    };
  }

  /** Cuánto usa la cuenta de cada límite hoy. */
  async contar(accountId: string, key: LimitKey): Promise<number> {
    if (key === 'channels') {
      // Un canal de prueba (simulado) no es un número de WhatsApp real: no cuenta.
      const rows = await this.prisma.channelConnection.findMany({ where: { accountId, type: 'WHATSAPP' }, select: { settings: true } });
      return rows.filter((r) => !(r.settings as { simulated?: boolean } | null)?.simulated).length;
    }
    if (key === 'users') {
      // Personas activas más invitaciones pendientes: si no, se salta el tope invitando. Un correo invitado dos veces cuenta una,
      // y el de alguien que ya es miembro no suma otra vez.
      const [miembros, invitaciones] = await Promise.all([
        this.prisma.membership.findMany({ where: { accountId, isActive: true }, select: { user: { select: { email: true } } } }),
        this.prisma.invitation.findMany({ where: { accountId, acceptedAt: null, expiresAt: { gt: new Date() } }, select: { email: true } }),
      ]);
      const correos = new Set(miembros.map((m) => m.user.email.toLowerCase()));
      const pendientes = new Set(invitaciones.map((i) => i.email.toLowerCase()).filter((e) => !correos.has(e)));
      return miembros.length + pendientes.size;
    }
    const desde = new Date(Date.now() - DIAS_CONTACTO_ACTIVO * 86_400_000);
    return this.prisma.person.count({
      where: { accountId, mergedIntoId: null, OR: [{ createdAt: { gte: desde } }, { conversations: { some: { lastMessageAt: { gte: desde } } } }] },
    });
  }

  private lectura(key: LimitKey, used: number, max: number): UsoDeLimite {
    return { key, used, max, percent: max > 0 ? Math.min(100, Math.round((used * 100) / max)) : 0, level: nivelDeUso(used, max) };
  }

  /** El uso de los tres límites para la pantalla «Suscripción». Si un límite bajó del 80 %, su aviso queda listo para volver a salir. */
  async uso(accountId: string): Promise<UsoDelPlan> {
    const { plan, max } = await this.topes(accountId);
    const limits = await Promise.all(LIMIT_KEYS.map(async (key) => this.lectura(key, await this.contar(accountId, key), max[key])));
    const libres = limits.filter((l) => l.level === 'ok').map((l) => l.key);
    if (libres.length) await this.prisma.planLimitAlert.deleteMany({ where: { accountId, limitKey: { in: libres } } });
    return { plan, limits };
  }

  /** Cuántos más puede agregar la cuenta de este límite (0 si ya llegó o pasó el tope). */
  async disponibles(accountId: string, key: LimitKey): Promise<number> {
    const { max } = await this.topes(accountId);
    return Math.max(0, max[key] - (await this.contar(accountId, key)));
  }

  /** Deja pasar si caben `cuantos` más; si no, falla con un mensaje claro de qué se alcanzó y cómo seguir. */
  async asegurarCupo(accountId: string, key: LimitKey, cuantos = 1): Promise<void> {
    const { plan, max } = await this.topes(accountId);
    const usado = await this.contar(accountId, key);
    if (usado + cuantos <= max[key]) return;
    throw new ForbiddenException({ statusCode: 403, code: 'PLAN_LIMIT', limit: key, used: usado, max: max[key], message: mensajeDeTope(key, plan, max[key], Math.max(0, max[key] - usado), cuantos) });
  }

  /**
   * Después de agregar `agregados`: si el uso llegó al 80 %, avisa una sola vez (el registro evita repetirlo). Si con esto
   * se cruzó el 80 % viniendo de abajo, el registro viejo se borra primero: el aviso vuelve a salir aunque nadie haya abierto
   * «Suscripción» mientras el uso bajaba. Un fallo aquí nunca frena a quien llama.
   */
  async avisarSiToca(accountId: string, key: LimitKey, agregados = 1): Promise<void> {
    try {
      const { max } = await this.topes(accountId);
      const used = await this.contar(accountId, key);
      if (nivelDeUso(used, max[key]) === 'ok') {
        await this.prisma.planLimitAlert.deleteMany({ where: { accountId, limitKey: key } });
        return;
      }
      if (nivelDeUso(Math.max(0, used - agregados), max[key]) === 'ok') await this.prisma.planLimitAlert.deleteMany({ where: { accountId, limitKey: key } });
      const claimed = await this.prisma.planLimitAlert.createMany({ data: [{ accountId, limitKey: key }], skipDuplicates: true });
      if (claimed.count === 1) this.events.emit(LIMITE_AL_80, { accountId, key, used, max: max[key] } satisfies LimiteAl80Evento);
    } catch (e) {
      this.logger.error(`No se pudo revisar el aviso del 80 % (${key}) de la cuenta ${accountId}: ${(e as Error).name}`);
    }
  }
}

/** Qué se alcanzó y cómo seguir, en palabras sencillas. */
export function mensajeDeTope(key: LimitKey, plan: string, max: number, caben = 0, pedidos = 1): string {
  const que = max === 1 ? ETIQUETA[key].singular : ETIQUETA[key].plural;
  const como = 'Para seguir, escribe a asistencia desde Ayuda y ampliamos tu plan.';
  if (pedidos > 1 && caben > 0) return `Esta carga trae ${pedidos.toLocaleString('es-CO')} ${ETIQUETA[key].plural} nuevos y tu plan ${plan} solo deja agregar ${caben.toLocaleString('es-CO')} más (el tope es ${max.toLocaleString('es-CO')}). Sube un archivo más corto o ${como.charAt(0).toLowerCase()}${como.slice(1)}`;
  if (key === 'channels') return `Tu plan ${plan} incluye ${max} ${que} y ya lo tienes. ${como}`;
  if (key === 'users') return `Tu plan ${plan} incluye ${max} ${que}, contando las invitaciones pendientes (vencen a los 7 días). Desactiva a alguien del equipo o ${como.charAt(0).toLowerCase()}${como.slice(1)}`;
  return `Tu plan ${plan} incluye ${max.toLocaleString('es-CO')} ${que}. ${como}`;
}
