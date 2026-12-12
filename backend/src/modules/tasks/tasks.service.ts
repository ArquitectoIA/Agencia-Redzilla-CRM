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
  isNextAction?: boolean;
  reason?: string;
  isReminder?: boolean;
  onlyIfNoReply?: boolean;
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
    return this.prisma.task.findMany({
      where,
      orderBy: { dueAt: params.bucket === 'done' ? 'desc' : 'asc' },
      take: params.bucket === 'open' ? 500 : 200,
      include: { person: { select: { id: true, name: true } } },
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
        personId: input.personId,
        conversationId: input.conversationId,
        opportunityId: input.opportunityId,
        assigneeId: input.assigneeId,
        createdById,
        isNextAction: input.isNextAction ?? false,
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

  async complete(taskId: string, status: 'DONE' | 'DISMISSED' = 'DONE') {
    const scope = TenantContext.current();
    const task = await this.ensure(taskId);
    if (isAdvisorScoped(scope) && task.assigneeId !== scope.userId) throw new ForbiddenException('No es tu seguimiento');
    const updated = await this.prisma.task.update({ where: { id: taskId }, data: { status, completedAt: new Date() } });
    this.avisarCambio(scope.accountId, updated.id);
    return updated;
  }

  async update(taskId: string, data: { title?: string; dueAt?: string; assigneeId?: string; kind?: string; team?: string | null }) {
    const scope = TenantContext.current();
    const { accountId } = scope;
    const task = await this.ensure(taskId);
    if (isAdvisorScoped(scope) && task.assigneeId !== scope.userId) throw new ForbiddenException('No es tu seguimiento');
    if (data.assigneeId && data.assigneeId !== task.assigneeId) await this.validarResponsable(accountId, data.assigneeId);
    const dueAt = data.dueAt ? new Date(data.dueAt) : undefined;
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      // Con fecha nueva, un recordatorio que ya avisó vuelve a avisar a su hora.
      data: { ...data, dueAt, remindedAt: dueAt && dueAt.getTime() !== task.dueAt?.getTime() ? null : undefined },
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

  nextActionFor(conversationId: string) {
    return this.prisma.task.findFirst({
      where: { accountId: TenantContext.current().accountId, conversationId, isNextAction: true, status: 'OPEN' },
    });
  }

  forPerson(accountId: string, personId: string) {
    return this.prisma.task.findMany({ where: { accountId, personId }, orderBy: { dueAt: 'desc' }, take: 50 });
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
