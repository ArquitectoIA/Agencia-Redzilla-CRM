import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { EventsService } from '../events/events.service.js';
import { TenantContext, isAdvisorScoped } from '../../common/context/tenant-context.js';
import { IDENTITY_MERGING, IdentityService, type IdentityMergingEvent } from '../identity/identity.service.js';
import { UsersService } from '../users/users.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

export interface CreateTaskInput {
  title: string;
  dueAt: string | Date;
  personId?: string;
  conversationId?: string;
  opportunityId?: string;
  assigneeId?: string;
  kind?: string;
  team?: string | null;
  notes?: string | null;
  priority?: string | null;
  repeat?: string | null;
  isNextAction?: boolean;
  reason?: string;
  isReminder?: boolean;
  onlyIfNoReply?: boolean;
}

/** La fecha que sigue en una tarea repetida. Si quedó muy atrás, salta a la primera que aún no ha pasado. */
export function siguienteFecha(desde: Date, repeat: string, ahora: Date): Date {
  for (let vuelta = 1; ; vuelta++) {
    const d = new Date(desde);
    if (repeat === 'SEMANAL') d.setUTCDate(d.getUTCDate() + 7 * vuelta);
    else {
      // Un 31 en un mes más corto cae en su último día.
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + vuelta);
      d.setUTCDate(Math.min(desde.getUTCDate(), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    }
    if (d > ahora) return d;
  }
}

/** Cuántos cambios guarda cada tarea; los más viejos se van. */
const HISTORIAL_MAXIMO = 50;

/** El historial de la tarea con un cambio más al final. */
function conCambio(historial: unknown, accion: string, por?: string | null, detalle?: string | null): Prisma.InputJsonValue {
  const antes = Array.isArray(historial) ? historial : [];
  return [...antes, { en: new Date().toISOString(), por: por ?? null, accion, detalle: detalle ?? null }].slice(-HISTORIAL_MAXIMO);
}

type Cambios = { title?: string; dueAt?: string; assigneeId?: string; kind?: string; team?: string | null; notes?: string | null; priority?: string | null; repeat?: string | null; pinned?: boolean; outcome?: string | null };

const NOMBRES: Record<string, string> = { title: 'título', dueAt: 'fecha', assigneeId: 'responsable', kind: 'tipo', team: 'equipo', notes: 'nota', priority: 'prioridad', repeat: 'repetición' };

/** Lo que vale un campo sin llenar. */
const VACIOS: Record<string, string> = { kind: 'SEGUIMIENTO', team: 'OTROS', priority: 'MEDIA' };

/** Qué quedó distinto, en palabras, para el historial. */
function resumenDeCambios(tarea: Record<string, unknown>, data: Cambios) {
  // La pantalla guarda la hora sin segundos y rellena lo vacío: nada de eso es un cambio.
  const minuto = (d: Date) => Math.floor(d.getTime() / 60_000);
  const texto = (campo: string, v: unknown) => (v instanceof Date ? minuto(v) : campo === 'dueAt' && typeof v === 'string' ? minuto(new Date(v)) : (v ?? VACIOS[campo] ?? null));
  const partes = Object.entries(NOMBRES).flatMap(([campo, nombre]) => {
    const nuevo = data[campo as keyof Cambios];
    return nuevo !== undefined && texto(campo, nuevo) !== texto(campo, tarea[campo]) ? [nombre] : [];
  });
  return partes.join(', ');
}

/** Seguimientos y «siguiente acción» de cada conversación (inspirado en Pipedrive). */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly events: EventsService,
    private readonly identity: IdentityService,
    private readonly users: UsersService,
  ) {}

  async list(params: { bucket?: 'overdue' | 'today' | 'upcoming' | 'open' | 'done' | 'all'; mine?: boolean; personId?: string; from?: string; to?: string }) {
    const scope = TenantContext.current();
    const where: Prisma.TaskWhereInput = { accountId: scope.accountId };
    if (isAdvisorScoped(scope) || params.mine) where.assigneeId = scope.userId;
    if (params.personId) where.personId = params.personId;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 86_400_000);
    switch (params.bucket) {
      case 'overdue':
        Object.assign(where, { status: 'OPEN', dueAt: { lt: new Date() } });
        break;
      case 'today':
        Object.assign(where, { status: 'OPEN', dueAt: { gte: new Date(), lt: end } });
        break;
      case 'upcoming':
        Object.assign(where, { status: 'OPEN', dueAt: { gte: end } });
        break;
      case 'open':
        // Todo lo pendiente: la agenda reparte en atrasadas, hoy y próximas con la hora de quien la mira.
        where.status = 'OPEN';
        break;
      case 'done':
        where.status = { in: ['DONE', 'DISMISSED'] };
        break;
      default:
        if (params.from || params.to) where.dueAt = { gte: params.from ? new Date(params.from) : undefined, lt: params.to ? new Date(params.to) : undefined };
    }
    const tareas = await this.prisma.task.findMany({
      where,
      // De lo cerrado solo se traen 200: las últimas en cerrarse, para que lo recién hecho siempre aparezca.
      orderBy: params.bucket === 'done' ? { completedAt: 'desc' } : { dueAt: 'asc' },
      take: params.bucket === 'open' ? 500 : 200,
      include: { person: { select: { id: true, name: true } } },
    });
    // La foto y el canal del contacto son cosa de identidad: se le piden a su servicio.
    const ids = [...new Set(tareas.flatMap((t) => (t.personId ? [t.personId] : [])))];
    const fichas = new Map((ids.length ? await this.identity.fichasBreves(scope.accountId, ids) : []).map((f) => [f.id, f]));
    return tareas.map((t) => ({ ...t, person: t.person ? { ...t.person, avatarUrl: fichas.get(t.person.id)?.avatarUrl ?? null, canal: fichas.get(t.person.id)?.canal ?? null } : null }));
  }

  /** Lo que tenía fecha en ese periodo, con lo justo para medir el cumplimiento. Las descartadas no cuentan. */
  compliance(from: string, to: string) {
    return this.prisma.task.findMany({
      where: { accountId: TenantContext.current().accountId, status: { not: 'DISMISSED' }, dueAt: { gte: new Date(from), lt: new Date(to) } },
      select: { assigneeId: true, team: true, status: true, dueAt: true, completedAt: true },
      take: 5000,
    });
  }

  async counts() {
    const scope = TenantContext.current();
    const base: Prisma.TaskWhereInput = { accountId: scope.accountId, status: 'OPEN' };
    if (isAdvisorScoped(scope)) base.assigneeId = scope.userId;
    const end = new Date();
    end.setHours(24, 0, 0, 0);
    const [overdue, today, upcoming] = await Promise.all([
      this.prisma.task.count({ where: { ...base, dueAt: { lt: new Date() } } }),
      this.prisma.task.count({ where: { ...base, dueAt: { gte: new Date(), lt: end } } }),
      this.prisma.task.count({ where: { ...base, dueAt: { gte: end } } }),
    ]);
    return { overdue, today, upcoming };
  }

  async create(input: CreateTaskInput) {
    const { accountId, userId, role } = TenantContext.current();
    if (role === 'VIEWER') throw new ForbiddenException('El observador no puede crear seguimientos');
    // El contacto y el responsable llegan del navegador: tienen que ser de esta cuenta.
    if (input.personId && !(await this.identity.findById(accountId, input.personId))) throw new NotFoundException('Contacto no encontrado');
    if (input.assigneeId && input.assigneeId !== userId) await this.validarResponsable(accountId, input.assigneeId);
    return this.createForSystem(accountId, { ...input, assigneeId: input.assigneeId ?? userId }, userId);
  }

  async createForSystem(accountId: string, input: CreateTaskInput & { assigneeId: string; suggestedByAi?: boolean }, createdById?: string) {
    if (input.isNextAction && input.conversationId) {
      // Solo hay una siguiente acción abierta por conversación.
      await this.prisma.task.updateMany({
        where: { accountId, conversationId: input.conversationId, isNextAction: true, status: 'OPEN' },
        data: { status: 'DISMISSED', completedAt: new Date() },
      });
    }
    const task = await this.prisma.task.create({
      data: {
        accountId,
        title: input.title,
        dueAt: new Date(input.dueAt),
        kind: input.kind,
        team: input.team,
        notes: input.notes,
        priority: input.priority,
        repeat: input.repeat,
        personId: input.personId,
        conversationId: input.conversationId,
        opportunityId: input.opportunityId,
        assigneeId: input.assigneeId,
        createdById,
        isNextAction: input.isNextAction ?? false,
        history: conCambio(null, 'creada', createdById),
        suggestedByAi: input.suggestedByAi ?? false,
        reason: input.reason,
        isReminder: input.isReminder ?? false,
        onlyIfNoReply: (input.isReminder && input.onlyIfNoReply) ?? false,
      },
    });
    await this.events.publish(accountId, 'task.created', { taskId: task.id, conversationId: input.conversationId ?? null });
    this.avisarCambio(accountId, task.id);
    return task;
  }

  /** Recordatorios que ya llegaron a su hora y todavía no avisaron (los más antiguos primero). */
  dueReminders(now: Date, take: number) {
    return this.prisma.task.findMany({ where: { isReminder: true, status: 'OPEN', remindedAt: null, dueAt: { lte: now } }, orderBy: { dueAt: 'asc' }, take });
  }

  /** Toma un recordatorio para avisarlo: si otro servidor lo tomó antes, devuelve falso. */
  async claimReminder(taskId: string, now: Date): Promise<boolean> {
    const claim = await this.prisma.task.updateMany({ where: { id: taskId, isReminder: true, remindedAt: null, status: 'OPEN' }, data: { remindedAt: now } });
    return claim.count > 0;
  }

  /** Cierra un recordatorio que ya no hace falta avisar (sin que nadie lo atienda). */
  async dismissReminder(accountId: string, taskId: string, reason: string, now: Date) {
    const closed = await this.prisma.task.update({ where: { id: taskId }, data: { status: 'DISMISSED', completedAt: now, reason } });
    this.avisarCambio(accountId, closed.id);
  }

  async complete(taskId: string, status: 'DONE' | 'DISMISSED' = 'DONE', motivo?: string) {
    const scope = TenantContext.current();
    const task = await this.ensure(taskId);
    if (isAdvisorScoped(scope) && task.assigneeId !== scope.userId) throw new ForbiddenException('No es tu seguimiento');
    // El asesor no descarta por su cuenta: queda pedido y lo decide el gerente.
    if (status === 'DISMISSED' && isAdvisorScoped(scope) && task.status === 'OPEN') {
      const pedida = await this.prisma.task.update({ where: { id: taskId }, data: { discardRequestedAt: new Date(), discardReason: motivo ?? null, history: conCambio(task.history, 'pidio-descartar', scope.userId, motivo) } });
      this.avisarCambio(scope.accountId, taskId);
      return pedida;
    }
    const completedAt = new Date();
    const cierre = {
      discardRequestedAt: null,
      discardReason: status === 'DISMISSED' ? (motivo ?? task.discardReason) : null,
      history: conCambio(task.history, status === 'DONE' ? 'hecha' : 'descartada', scope.userId, status === 'DISMISSED' ? (motivo ?? task.discardReason) : null),
    };
    if (status === 'DONE' && task.repeat && task.status === 'OPEN') {
      // Se toma la tarea antes de crear la siguiente: con dos clics a la vez solo nace una.
      const tomada = await this.prisma.task.updateMany({ where: { id: taskId, status: 'OPEN' }, data: { status, completedAt, ...cierre } });
      if (tomada.count) await this.repetir(task, completedAt);
      this.avisarCambio(scope.accountId, taskId);
      return { ...task, status, completedAt };
    }
    const updated = await this.prisma.task.update({ where: { id: taskId }, data: { status, completedAt, ...cierre } });
    this.avisarCambio(scope.accountId, updated.id);
    return updated;
  }

  /** El gerente no aprueba el descarte: la tarea sigue pendiente. */
  async rechazarDescarte(taskId: string) {
    const scope = TenantContext.current();
    const task = await this.ensure(taskId);
    if (!task.discardRequestedAt) return task;
    const updated = await this.prisma.task.update({ where: { id: taskId }, data: { discardRequestedAt: null, discardReason: null, history: conCambio(task.history, 'descarte-rechazado', scope.userId) } });
    this.avisarCambio(scope.accountId, updated.id);
    return updated;
  }

  /** Devuelve a pendientes una tarea cerrada o descartada por error. */
  async reopen(taskId: string) {
    const scope = TenantContext.current();
    const task = await this.ensure(taskId);
    if (isAdvisorScoped(scope) && task.assigneeId !== scope.userId) throw new ForbiddenException('No es tu seguimiento');
    if (task.status === 'OPEN') return task;
    // Si mientras tanto la conversación recibió otra siguiente acción, esta vuelve como tarea normal.
    const reemplazada =
      task.isNextAction && task.conversationId
        ? (await this.prisma.task.count({ where: { accountId: scope.accountId, conversationId: task.conversationId, isNextAction: true, status: 'OPEN' } })) > 0
        : false;
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      // Hecha y repetida: la siguiente ya nació, así que esta vuelve sin repetición para no duplicar la serie.
      data: { status: 'OPEN', completedAt: null, outcome: null, discardReason: null, history: conCambio(task.history, 'recuperada', scope.userId), repeat: task.status === 'DONE' && task.repeat ? null : undefined, isNextAction: reemplazada ? false : undefined },
    });
    this.avisarCambio(scope.accountId, updated.id);
    return updated;
  }

  async update(taskId: string, data: Cambios) {
    const scope = TenantContext.current();
    const { accountId } = scope;
    const task = await this.ensure(taskId);
    if (isAdvisorScoped(scope) && task.assigneeId !== scope.userId) throw new ForbiddenException('No es tu seguimiento');
    if (data.assigneeId && data.assigneeId !== task.assigneeId) await this.validarResponsable(accountId, data.assigneeId);
    const dueAt = data.dueAt ? new Date(data.dueAt) : undefined;
    const cambios = resumenDeCambios(task, data);
    let history = cambios ? conCambio(task.history, 'cambio', scope.userId, cambios) : undefined;
    if (data.outcome && data.outcome !== task.outcome) history = conCambio(history ?? task.history, 'resultado', scope.userId, data.outcome);
    if (data.pinned !== undefined && data.pinned !== task.pinned) history = conCambio(history ?? task.history, data.pinned ? 'fijada' : 'soltada', scope.userId);
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      // Con fecha nueva, un recordatorio que ya avisó vuelve a avisar a su hora.
      data: { ...data, dueAt, history, remindedAt: dueAt && dueAt.getTime() !== task.dueAt?.getTime() ? null : undefined },
    });
    this.avisarCambio(accountId, updated.id);
    return updated;
  }

  /** Cierra la siguiente acción abierta de una conversación (la reemplaza un mensaje programado). Devuelve cuántas cerró. */
  async dismissNextAction(accountId: string, conversationId: string): Promise<number> {
    const res = await this.prisma.task.updateMany({
      where: { accountId, conversationId, isNextAction: true, status: 'OPEN' },
      data: { status: 'DISMISSED', completedAt: new Date() },
    });
    return res.count;
  }

  /**
   * Deshace un seguimiento que creó Redzy (D2): lo descarta, sin pedir permiso al gerente (lo creó esta misma acción). Solo si
   * sigue pendiente: si alguien ya lo hizo, lo cambió o lo descartó, se queda como lo dejó. Devuelve si lo descartó.
   */
  async undoCreated(taskId: string): Promise<boolean> {
    const { accountId } = TenantContext.current();
    const res = await this.prisma.task.updateMany({ where: { id: taskId, accountId, status: 'OPEN' }, data: { status: 'DISMISSED', completedAt: new Date(), reason: 'Deshecho desde Redzy' } });
    if (res.count) this.avisarCambio(accountId, taskId);
    return res.count > 0;
  }

  /** Devuelve a pendiente la «siguiente acción» que descartó un mensaje programado, si nadie abrió otra en ese chat mientras tanto. */
  async restoreNextAction(conversationId: string, taskId: string): Promise<boolean> {
    const { accountId } = TenantContext.current();
    if (await this.prisma.task.count({ where: { accountId, conversationId, isNextAction: true, status: 'OPEN' } })) return false;
    const res = await this.prisma.task.updateMany({ where: { id: taskId, accountId, conversationId, isNextAction: true, status: 'DISMISSED' }, data: { status: 'OPEN', completedAt: null } });
    if (res.count) this.avisarCambio(accountId, taskId);
    return res.count > 0;
  }

  nextActionFor(conversationId: string) {
    return this.prisma.task.findFirst({
      where: { accountId: TenantContext.current().accountId, conversationId, isNextAction: true, status: 'OPEN' },
    });
  }

  forPerson(accountId: string, personId: string) {
    return this.prisma.task.findMany({ where: { accountId, personId }, orderBy: { dueAt: 'desc' }, take: 50 });
  }

  /** La siguiente vuelta de una tarea repetida: la misma, con la fecha corrida. */
  private repetir(t: Awaited<ReturnType<TasksService['ensure']>>, ahora: Date) {
    return this.createForSystem(t.accountId, {
      title: t.title,
      dueAt: siguienteFecha(t.dueAt, t.repeat!, ahora),
      assigneeId: t.assigneeId,
      kind: t.kind ?? undefined,
      team: t.team,
      notes: t.notes,
      priority: t.priority,
      repeat: t.repeat,
      personId: t.personId ?? undefined,
      conversationId: t.conversationId ?? undefined,
      opportunityId: t.opportunityId ?? undefined,
      isReminder: t.isReminder,
      onlyIfNoReply: t.onlyIfNoReply,
    }, t.createdById ?? undefined);
  }

  /** El aviso llega a toda la cuenta, así que solo lleva el identificador: cada pantalla vuelve a pedir lo que puede ver. */
  private avisarCambio(accountId: string, id: string) {
    this.realtime.toAccount(accountId, 'task.updated', { id });
  }

  private async validarResponsable(accountId: string, userId: string) {
    if (!(await this.users.puedeRecibirTareas(accountId, userId))) throw new BadRequestException('Esa persona no puede ser responsable en esta cuenta');
  }

  private async ensure(taskId: string) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, accountId: TenantContext.current().accountId } });
    if (!task) throw new NotFoundException('Seguimiento no encontrado');
    return task;
  }

  @OnEvent(IDENTITY_MERGING, { promisify: true })
  async onMerge(e: IdentityMergingEvent) {
    await this.prisma.task.updateMany({ where: { accountId: e.accountId, personId: e.absorbedId }, data: { personId: e.keepId } });
  }
}
