import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { EventsService } from '../events/events.service.js';
import { AuditService, type AuditOrigin } from '../audit/audit.service.js';
import { TenantContext, isAdvisorScoped } from '../../common/context/tenant-context.js';
import { IDENTITY_MERGING, type IdentityMergingEvent } from '../identity/identity.service.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { DEFAULT_FREE_STAGES, DEFAULT_STAGES } from '../tenancy/account-bootstrap.service.js';
import type { ChannelType, Prisma, StageKind } from '../../generated/prisma/client.js';

const DAY = 86_400_000;

/** Filtros del tablero: todos opcionales y se pueden combinar. */
export interface BoardFilters {
  pipelineId?: string;
  ownerId?: string;
  search?: string;
  /** Cuándo se creó la oportunidad. */
  createdFrom?: string;
  createdTo?: string;
  /** Última interacción: último mensaje del chat (de cualquiera de los dos lados). */
  interactionFrom?: string;
  interactionTo?: string;
  /** Última vez que escribió el cliente. */
  seenFrom?: string;
  seenTo?: string;
  channel?: ChannelType;
  tagId?: string;
  onlyStale?: boolean;
  /** Solo los chats que esta persona marcó con la estrella. */
  onlyFavorites?: boolean;
  /** Solo los chats archivados por quien consulta. */
  onlyArchived?: boolean;
  /** Chats que atiende la IA ('on') o que no ('off'). */
  ai?: 'on' | 'off';
}

/** El filtro de asesores llega como una lista separada por comas (uno o varios). */
function asesoresDe(valor: string): string | { in: string[] } {
  const ids = [...new Set(valor.split(',').map((x) => x.trim()).filter(Boolean))];
  return ids.length === 1 ? ids[0]! : { in: ids };
}

/** Cómo estaba una oportunidad antes de que Redzy la moviera de columna (D2). */
export interface PreviousStage {
  id: string;
  enteredAt: string;
  closedAt: string | null;
  lostReason: string | null;
  lostNote: string | null;
}

@Injectable()
export class PipelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly events: EventsService,
    private readonly audit: AuditService,
  ) {}

  async pipelines() {
    return this.prisma.pipeline.findMany({
      where: { accountId: TenantContext.current().accountId },
      include: { stages: { orderBy: { position: 'asc' } }, channel: { select: { id: true, type: true, name: true, displayIdentifier: true } }, _count: { select: { opportunities: true } } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Personas de la cuenta con alguna oportunidad en alguna de esas etapas (sin repetir). */
  async personIdsInStages(accountId: string, stageIds: string[]): Promise<string[]> {
    if (!stageIds.length) return [];
    const rows = await this.prisma.opportunity.findMany({
      where: { accountId, stageId: { in: stageIds } },
      distinct: ['personId'],
      select: { personId: true },
    });
    return rows.map((r) => r.personId);
  }

  /** De esos ids, los que son etapas de la cuenta. */
  async stageIdsInAccount(accountId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    return (await this.prisma.stage.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  }

  lostReasons() {
    return this.prisma.lostReason.findMany({ where: { accountId: TenantContext.current().accountId }, orderBy: { label: 'asc' } });
  }

  /** Tablero Kanban: columnas con total, valor esperado y tarjetas estancadas resaltadas. */
  async board(params: BoardFilters) {
    const scope = TenantContext.current();
    const pipeline = await this.prisma.pipeline.findFirst({
      where: { accountId: scope.accountId, ...(params.pipelineId ? { id: params.pipelineId } : { isDefault: true }) },
      include: { stages: { orderBy: { position: 'asc' } } },
    });
    if (!pipeline) throw new NotFoundException('Embudo no encontrado');

    const where: Prisma.OpportunityWhereInput = { accountId: scope.accountId, pipelineId: pipeline.id };
    if (isAdvisorScoped(scope)) where.ownerId = scope.userId;
    else if (params.ownerId) where.ownerId = asesoresDe(params.ownerId);
    if (params.search) where.OR = [{ title: { contains: params.search, mode: 'insensitive' } }, { person: { name: { contains: params.search, mode: 'insensitive' } } }];
    if (params.createdFrom || params.createdTo) where.createdAt = { gte: params.createdFrom ? new Date(params.createdFrom) : undefined, lte: params.createdTo ? new Date(params.createdTo) : undefined };
    if (params.tagId) where.person = { tags: { some: { tagId: params.tagId } } };
    // Las columnas de ganado/perdido solo muestran los cierres de los últimos 30 días.
    const recent = new Date(Date.now() - 30 * DAY);
    const and: Prisma.OpportunityWhereInput[] = [{ OR: [{ closedAt: null }, { closedAt: { gte: recent } }] }];

    // Mis favoritos (la estrella es de cada persona del equipo).
    const favoriteRows = await this.prisma.conversationUserState.findMany({ where: { accountId: scope.accountId, userId: scope.userId, favoritedAt: { not: null } }, select: { conversationId: true } });
    const favoriteIds = new Set(favoriteRows.map((r) => r.conversationId));
    if (params.onlyFavorites) and.push({ conversationId: { in: [...favoriteIds] } });
    const archivedRows = await this.prisma.conversationUserState.findMany({ where: { accountId: scope.accountId, userId: scope.userId, archivedAt: { not: null } }, select: { conversationId: true } });
    const archivedIds = new Set(archivedRows.map((r) => r.conversationId));
    if (params.onlyArchived) and.push({ conversationId: { in: [...archivedIds] } });
    if (params.ai) {
      const conIa = await this.prisma.conversation.findMany({ where: { accountId: scope.accountId, aiEnabled: true, aiState: 'ATTENDING' }, select: { id: true } });
      const ids = conIa.map((c) => c.id);
      and.push(params.ai === 'on' ? { conversationId: { in: ids } } : { OR: [{ conversationId: null }, { conversationId: { notIn: ids } }] });
    }

    // Filtros que viven en el chat: canal, última interacción y última vez que escribió el cliente.
    const convWhere: Prisma.ConversationWhereInput = {};
    if (params.channel) convWhere.channel = { type: params.channel };
    if (params.interactionFrom || params.interactionTo) convWhere.lastMessageAt = { gte: params.interactionFrom ? new Date(params.interactionFrom) : undefined, lte: params.interactionTo ? new Date(params.interactionTo) : undefined };
    if (params.seenFrom || params.seenTo) convWhere.lastInboundAt = { gte: params.seenFrom ? new Date(params.seenFrom) : undefined, lte: params.seenTo ? new Date(params.seenTo) : undefined };
    if (Object.keys(convWhere).length) {
      const convs = await this.prisma.conversation.findMany({ where: { accountId: scope.accountId, ...convWhere }, select: { id: true } });
      and.push({ conversationId: { in: convs.map((c) => c.id) } });
    }
    // Un embudo de un número solo muestra a los contactos que escriben desde ese número.
    if (pipeline.channelId) and.push({ person: { conversations: { some: { channelId: pipeline.channelId } } } });
    where.AND = and;

    const opportunities = await this.prisma.opportunity.findMany({
      where,
      orderBy: [{ stageEnteredAt: 'asc' }],
      include: {
        person: {
          select: { id: true, name: true, identifiers: { select: { type: true, value: true }, where: { retiredAt: null, type: { not: 'WA_USERNAME' } }, orderBy: { createdAt: 'desc' }, take: 2 }, tags: { select: { tag: { select: { id: true, name: true, color: true } } }, take: 8 }, blockedAt: true },
        },
      },
    });
    // Datos del chat y usuario de WhatsApp de cada tarjeta (canal, asesor asignado, última actividad).
    // Una oportunidad creada a mano puede no traer el chat vinculado: se usa el último chat de esa persona, para que la tarjeta lo abra.
    // En un embudo de un número, el chat de cada tarjeta es siempre el de ese número.
    const sinChat = [...new Set(opportunities.filter((o) => pipeline.channelId || !o.conversationId).map((o) => o.personId))];
    const chatsDePersona = new Map<string, string>();
    if (sinChat.length) {
      const filas = await this.prisma.conversation.findMany({ where: { accountId: scope.accountId, personId: { in: sinChat }, ...(pipeline.channelId ? { channelId: pipeline.channelId } : {}) }, orderBy: { lastMessageAt: 'desc' }, select: { id: true, personId: true } });
      for (const f of filas) if (!chatsDePersona.has(f.personId)) chatsDePersona.set(f.personId, f.id);
    }
    const chatDe = (o: { conversationId: string | null; personId: string }) => (pipeline.channelId ? chatsDePersona.get(o.personId) ?? null : o.conversationId ?? chatsDePersona.get(o.personId) ?? null);
    const convIds = [...new Set(opportunities.map((o) => chatDe(o)).filter((x): x is string => !!x))];
    const convRows = convIds.length
      ? await this.prisma.conversation.findMany({ where: { id: { in: convIds } }, select: { id: true, assigneeId: true, lastMessageAt: true, lastInboundAt: true, aiEnabled: true, aiState: true, channel: { select: { type: true, name: true } } } })
      : [];
    const convById = new Map(convRows.map((c) => [c.id, c]));
    // Último mensaje de cada chat (quién lo escribió y cuándo) y la próxima tarea abierta de cada oportunidad.
    const ultimos = new Map<string, { type: string; body: string | null; direction: string; senderType: string; senderUserId: string | null; createdAt: Date }>();
    if (convIds.length) {
      const filas = await this.prisma.$queryRaw<{ conversationId: string; type: string; body: string | null; direction: string; senderType: string; senderUserId: string | null; createdAt: Date }[]>`
        SELECT DISTINCT ON ("conversationId") "conversationId", "type"::text AS "type", "body", "direction"::text AS "direction", "senderType"::text AS "senderType", "senderUserId", "createdAt"
        FROM "Message" WHERE "conversationId" = ANY(${convIds}::text[]) ORDER BY "conversationId", "createdAt" DESC`;
      for (const f of filas) ultimos.set(f.conversationId, f);
    }
    const oppIds = opportunities.map((o) => o.id);
    const tareas = oppIds.length
      ? await this.prisma.task.findMany({ where: { accountId: scope.accountId, status: 'OPEN', OR: [{ opportunityId: { in: oppIds } }, { personId: { in: [...new Set(opportunities.map((o) => o.personId))] } }] }, orderBy: { dueAt: 'asc' }, select: { opportunityId: true, personId: true, title: true, dueAt: true } })
      : [];
    const proximaTarea = (o: { id: string; personId: string }) => tareas.find((t) => t.opportunityId === o.id) ?? tareas.find((t) => t.personId === o.personId) ?? null;
    const personIds = [...new Set(opportunities.map((o) => o.personId))];
    const userRows = personIds.length
      ? await this.prisma.personIdentifier.findMany({ where: { accountId: scope.accountId, personId: { in: personIds }, type: 'WA_USERNAME', retiredAt: null }, select: { personId: true, value: true } })
      : [];
    const usernameByPerson = new Map(userRows.map((u) => [u.personId, u.value]));

    const now = Date.now();
    const columns = pipeline.stages.map((stage) => {
      const cards = opportunities
        .filter((o) => o.stageId === stage.id)
        .map((o) => {
          const daysInStage = Math.floor((now - o.stageEnteredAt.getTime()) / DAY);
          const chatId = chatDe(o);
          const conv = chatId ? convById.get(chatId) : undefined;
          return {
            ...o,
            value: Number(o.value),
            daysInStage,
            isStale: stage.kind === 'OPEN' && daysInStage > stage.staleDays,
            waUsername: usernameByPerson.get(o.personId) ?? null,
            conversation: conv ? { id: conv.id, channelType: conv.channel.type, channelName: conv.channel.name, assigneeId: conv.assigneeId, lastMessageAt: conv.lastMessageAt, lastInboundAt: conv.lastInboundAt, aiEnabled: conv.aiEnabled, aiState: conv.aiState } : null,
            lastMessage: chatId && ultimos.has(chatId) ? { type: ultimos.get(chatId)!.type, preview: (ultimos.get(chatId)!.body ?? '').slice(0, 160), direction: ultimos.get(chatId)!.direction, senderType: ultimos.get(chatId)!.senderType, senderUserId: ultimos.get(chatId)!.senderUserId, createdAt: ultimos.get(chatId)!.createdAt } : null,
            nextTask: (() => { const t = proximaTarea(o); return t ? { title: t.title, dueAt: t.dueAt } : null; })(),
            favorite: !!(chatId && favoriteIds.has(chatId)),
            archived: !!(chatId && archivedIds.has(chatId)),
          };
        })
        .filter((c) => !params.onlyStale || c.isStale);
      const total = cards.reduce((sum, c) => sum + c.value, 0);
      return { stage, cards, count: cards.length, total, expected: Math.round((total * stage.probability) / 100) };
    });
    return { pipeline, columns };
  }

  // ───────────── Varios embudos ─────────────

  /** Embudo nuevo con las etapas por defecto, al final de las pestañas; el primero que existe queda como principal. */
  async createPipeline(name: string, channelId?: string | null, kind: 'SALES' | 'FREE' = 'SALES') {
    const { accountId } = TenantContext.current();
    await this.checkNumber(accountId, channelId ?? null);
    const existing = await this.prisma.pipeline.findMany({ where: { accountId }, select: { position: true } });
    const position = existing.reduce((max, p) => Math.max(max, p.position + 1), 0);
    const pipeline = await this.prisma.pipeline.create({ data: { accountId, name, position, channelId: channelId ?? null, isDefault: existing.length === 0, kind } });
    await this.prisma.stage.createMany({ data: (kind === 'FREE' ? DEFAULT_FREE_STAGES : DEFAULT_STAGES).map((s, i) => ({ ...s, accountId, pipelineId: pipeline.id, position: i })) });
    return this.pipelines();
  }

  /** Un número (canal) solo puede tener un embudo: debe ser de la cuenta y no estar usado por otro embudo. */
  private async checkNumber(accountId: string, channelId: string | null, exceptPipelineId?: string) {
    if (!channelId) return;
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: channelId, accountId }, select: { id: true } });
    if (!channel) throw new BadRequestException('Ese número no es de esta cuenta');
    const usado = await this.prisma.pipeline.findFirst({ where: { channelId, ...(exceptPipelineId ? { id: { not: exceptPipelineId } } : {}) }, select: { name: true } });
    if (usado) throw new ConflictException(`Ese número ya tiene su embudo («${usado.name}»). Solo puede haber un embudo por número`);
  }

  /** Cambia el nombre y/o el número del embudo (con `channelId: null` se le quita el número). */
  async updatePipeline(pipelineId: string, data: { name?: string; channelId?: string | null }) {
    const { accountId } = TenantContext.current();
    const found = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId } });
    if (!found) throw new NotFoundException('Embudo no encontrado');
    if (data.channelId !== undefined) await this.checkNumber(accountId, data.channelId, pipelineId);
    await this.prisma.pipeline.update({ where: { id: pipelineId }, data: { ...(data.name !== undefined ? { name: data.name } : {}), ...(data.channelId !== undefined ? { channelId: data.channelId } : {}) } });
    return this.pipelines();
  }

  async renamePipeline(pipelineId: string, name: string) {
    return this.updatePipeline(pipelineId, { name });
  }

  /**
   * Borra un embudo (cualquiera, también el último). Se van con él sus etapas y sus oportunidades; los contactos y los
   * chats no se tocan. Si era el principal, el que quede primero pasa a serlo.
   */
  async deletePipeline(pipelineId: string) {
    const { accountId } = TenantContext.current();
    const found = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId } });
    if (!found) throw new NotFoundException('Embudo no encontrado');
    const oportunidades = await this.prisma.opportunity.count({ where: { pipelineId } });
    await this.prisma.$transaction([
      this.prisma.opportunity.deleteMany({ where: { pipelineId } }),
      this.prisma.stage.deleteMany({ where: { pipelineId } }),
      this.prisma.pipeline.delete({ where: { id: pipelineId } }),
    ]);
    if (found.isDefault) {
      const siguiente = await this.prisma.pipeline.findFirst({ where: { accountId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
      if (siguiente) await this.prisma.pipeline.update({ where: { id: siguiente.id }, data: { isDefault: true } });
    }
    await this.audit.log('pipeline.deleted', 'Pipeline', pipelineId, { name: found.name, opportunities: oportunidades });
    this.realtime.toAccount(accountId, 'opportunity.updated', {});
    return this.pipelines();
  }

  /** Nuevo orden de las pestañas: la lista trae los embudos de la cuenta en el orden elegido. */
  async reorderPipelines(ids: string[]) {
    const { accountId } = TenantContext.current();
    const propios = await this.prisma.pipeline.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } });
    if (propios.length !== new Set(ids).size) throw new BadRequestException('Alguno de los embudos no es de esta cuenta');
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.pipeline.update({ where: { id }, data: { position } })));
    return this.pipelines();
  }

  // ───────────── Agregar contactos a mano ─────────────

  /** Contactos de la cuenta que todavía no están (abiertos) en este embudo, para poder ponerlos a mano. */
  async availableContacts(pipelineId: string, search?: string) {
    const scope = TenantContext.current();
    const pipeline = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId: scope.accountId }, select: { id: true, channelId: true } });
    if (!pipeline) throw new NotFoundException('Embudo no encontrado');
    const texto = search?.trim();
    const where: Prisma.PersonWhereInput = {
      accountId: scope.accountId,
      mergedIntoId: null,
      opportunities: { none: { pipelineId, stage: { kind: 'OPEN' } } },
      // En el embudo de un número solo se ofrecen los que han escrito desde ese número.
      ...(pipeline.channelId ? { conversations: { some: { channelId: pipeline.channelId } } } : {}),
    };
    if (isAdvisorScoped(scope)) where.ownerId = scope.userId;
    if (texto) where.OR = [{ name: { contains: texto, mode: 'insensitive' } }, { identifiers: { some: { value: { contains: texto, mode: 'insensitive' } } } }];
    return this.prisma.person.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, name: true, avatarUrl: true, identifiers: { where: { type: { in: ['PHONE', 'EMAIL'] } }, select: { type: true, value: true }, take: 2 } },
    });
  }

  /**
   * Pone varios contactos en la etapa elegida del embudo (la primera si no se elige). Cada uno queda enlazado con su chat más reciente (si lo tiene),
   * así la tarjeta abre el chat. Los que ya estaban en el embudo se saltan sin error.
   */
  async addContacts(pipelineId: string, personIds: string[], stageId?: string) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede agregar contactos al embudo');
    if (stageId) {
      const etapa = await this.prisma.stage.findFirst({ where: { id: stageId, pipelineId, accountId: scope.accountId }, select: { kind: true } });
      if (!etapa) throw new BadRequestException('La etapa no es de ese embudo');
    }
    const destino = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId: scope.accountId }, select: { channelId: true } });
    const ids = [...new Set(personIds)];
    const people = await this.prisma.person.findMany({
      where: { accountId: scope.accountId, id: { in: ids }, mergedIntoId: null, ...(isAdvisorScoped(scope) ? { ownerId: scope.userId } : {}) },
      select: { id: true, name: true },
    });
    if (people.length !== ids.length) throw new BadRequestException('Alguno de los contactos no existe o no es tuyo');
    let added = 0;
    let skipped = 0;
    let sinLinea = 0;
    for (const p of people) {
      // Con número, solo entra quien ha escrito desde ese número, y queda con ese chat.
      const chat = await this.prisma.conversation.findFirst({ where: { accountId: scope.accountId, personId: p.id, ...(destino?.channelId ? { channelId: destino.channelId } : {}) }, orderBy: { lastMessageAt: 'desc' }, select: { id: true } });
      if (destino?.channelId && !chat) {
        sinLinea += 1;
        continue;
      }
      try {
        await this.create({ personId: p.id, title: p.name ?? 'Contacto', pipelineId, stageId, conversationId: chat?.id });
        added += 1;
      } catch (e) {
        if (!(e instanceof ConflictException)) throw e;
        skipped += 1;
      }
    }
    return { added, skipped, sinLinea };
  }

  /** Saca una oportunidad del embudo (el contacto y su chat siguen donde estaban). */
  async removeOpportunity(opportunityId: string) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede quitar oportunidades');
    const opp = await this.prisma.opportunity.findFirst({ where: { id: opportunityId, accountId: scope.accountId } });
    if (!opp) throw new NotFoundException('Oportunidad no encontrada');
    if (isAdvisorScoped(scope) && opp.ownerId && opp.ownerId !== scope.userId) throw new ForbiddenException('No es tu oportunidad');
    await this.prisma.opportunity.delete({ where: { id: opportunityId } });
    await this.audit.log('opportunity.removed', 'Opportunity', opportunityId, { title: opp.title, personId: opp.personId });
    this.realtime.toAccount(scope.accountId, 'opportunity.updated', { id: opportunityId });
    return { ok: true };
  }

  async list(params: { pipelineId?: string; status?: 'open' | 'won' | 'lost' | 'all'; ownerId?: string; from?: string; to?: string; minValue?: number; maxValue?: number }) {
    const scope = TenantContext.current();
    const where: Prisma.OpportunityWhereInput = { accountId: scope.accountId };
    if (isAdvisorScoped(scope)) where.ownerId = scope.userId;
    else if (params.ownerId) where.ownerId = asesoresDe(params.ownerId);
    if (params.pipelineId) where.pipelineId = params.pipelineId;
    if (params.status === 'open') where.stage = { kind: 'OPEN' };
    if (params.status === 'won') where.stage = { kind: 'WON' };
    if (params.status === 'lost') where.stage = { kind: 'LOST' };
    if (params.from || params.to) where.createdAt = { gte: params.from ? new Date(params.from) : undefined, lte: params.to ? new Date(params.to) : undefined };
    if (params.minValue !== undefined || params.maxValue !== undefined) where.value = { gte: params.minValue, lte: params.maxValue };
    const items = await this.prisma.opportunity.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: { stage: true, person: { select: { id: true, name: true } } },
    });
    return items.map((o) => ({ ...o, value: Number(o.value) }));
  }

  /**
   * Página de oportunidades para la API pública: orden estable (actualización e id) y paginación por cursor.
   * Trae solo lo necesario de la etapa; el contrato público lo arma quien llama.
   */
  async listPage(params: { kind?: StageKind; personId?: string; cursor?: string; take?: number }) {
    const scope = TenantContext.current();
    const take = Math.min(params.take ?? 50, 100);
    const where: Prisma.OpportunityWhereInput = { accountId: scope.accountId };
    if (isAdvisorScoped(scope)) where.ownerId = scope.userId;
    if (params.kind) where.stage = { kind: params.kind };
    if (params.personId) where.personId = params.personId;
    const rows = await this.prisma.opportunity.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      include: { stage: { select: { id: true, name: true, kind: true } } },
    });
    const hasMore = rows.length > take;
    const items = rows.slice(0, take);
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  /** Una oportunidad de la cuenta para la API pública. */
  async findOne(id: string) {
    const scope = TenantContext.current();
    const where: Prisma.OpportunityWhereInput = { id, accountId: scope.accountId };
    if (isAdvisorScoped(scope)) where.ownerId = scope.userId;
    const opportunity = await this.prisma.opportunity.findFirst({ where, include: { stage: { select: { id: true, name: true, kind: true } } } });
    if (!opportunity) throw new NotFoundException('Oportunidad no encontrada');
    return opportunity;
  }

  async create(input: { personId: string; title: string; value?: number; stageId?: string; pipelineId?: string; conversationId?: string; ownerId?: string }) {
    const { accountId, userId } = TenantContext.current();
    return this.createForSystem(accountId, { ...input, ownerId: input.ownerId ?? userId });
  }

  async createForSystem(
    accountId: string,
    input: { personId: string; title: string; value?: number; stageId?: string; pipelineId?: string; conversationId?: string; ownerId?: string | null; attribution?: Record<string, unknown> | null },
  ) {
    // Sin embudo elegido va al de la cuenta por defecto. Con uno elegido se busca dentro de la cuenta (nunca uno ajeno).
    const pipeline = await this.prisma.pipeline.findFirst({
      where: input.pipelineId ? { id: input.pipelineId, accountId } : { accountId, isDefault: true },
      include: { stages: { orderBy: { position: 'asc' }, take: 1 } },
    });
    if (!pipeline) throw new BadRequestException(input.pipelineId ? 'El embudo no existe' : 'La cuenta no tiene embudo');
    // Un embudo de un número solo recibe contactos que escriben desde ese número, con el chat de ese número.
    if (pipeline.channelId) {
      const chat = await this.prisma.conversation.findFirst({
        where: { accountId, personId: input.personId, channelId: pipeline.channelId, ...(input.conversationId ? { id: input.conversationId } : {}) },
        orderBy: { lastMessageAt: 'desc' },
        select: { id: true },
      });
      if (!chat) throw new BadRequestException('Este contacto no ha escrito desde el número de este embudo');
      input = { ...input, conversationId: chat.id };
    }
    let tipoEtapa: string | undefined;
    if (input.pipelineId) {
      if (!pipeline.stages.length) throw new BadRequestException('El embudo no tiene etapas');
      if (input.stageId) {
        const elegida = await this.prisma.stage.findFirst({ where: { id: input.stageId, pipelineId: pipeline.id } });
        if (!elegida) throw new BadRequestException('La etapa no es de ese embudo');
        tipoEtapa = elegida.kind;
      }
      // Una persona está una sola vez (abierta) en cada embudo; para estar en otro, se elige otro embudo.
      const yaEsta = await this.prisma.opportunity.findFirst({
        where: { accountId, personId: input.personId, pipelineId: pipeline.id, stage: { kind: 'OPEN' } },
        select: { id: true },
      });
      if (yaEsta) throw new ConflictException('La persona ya está en este embudo');
    }
    const stageId = input.stageId ?? pipeline.stages[0].id;
    const opp = await this.prisma.opportunity.create({
      data: {
        accountId,
        pipelineId: pipeline.id,
        stageId,
        personId: input.personId,
        conversationId: input.conversationId,
        ownerId: input.ownerId ?? null,
        title: input.title,
        value: input.value ?? 0,
        // Añadir a mano a Ganado o Perdido: queda cerrada desde ya (cuenta en los informes con su fecha).
        closedAt: tipoEtapa === 'WON' || tipoEtapa === 'LOST' ? new Date() : undefined,
        attribution: (input.attribution ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    await this.events.publish(accountId, 'opportunity.created', { opportunityId: opp.id, personId: input.personId, stageId });
    this.realtime.toAccount(accountId, 'opportunity.updated', { id: opp.id });
    return opp;
  }

  /**
   * Mueve de etapa. Ganado pide el valor; perdido pide el motivo (y explicación si es «Otro»).
   * La compra se reporta a los anuncios con el pago, no con la etapa (regla del PDF).
   */
  async move(opportunityId: string, input: { stageId: string; value?: number; lostReason?: string; lostNote?: string }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede mover oportunidades');
    const opp = await this.prisma.opportunity.findFirst({ where: { id: opportunityId, accountId: scope.accountId }, include: { stage: true } });
    if (!opp) throw new NotFoundException('Oportunidad no encontrada');
    if (isAdvisorScoped(scope) && opp.ownerId && opp.ownerId !== scope.userId) throw new ForbiddenException('No es tu oportunidad');
    const stage = await this.prisma.stage.findFirst({ where: { id: input.stageId, pipelineId: opp.pipelineId } });
    if (!stage) throw new BadRequestException('Etapa inválida');

    const value = input.value ?? Number(opp.value);
    if (stage.kind === 'WON' && !(value > 0)) throw new BadRequestException('Para marcar como ganada escribe el valor de la venta');
    if (stage.kind === 'LOST') {
      if (!input.lostReason) throw new BadRequestException('Elige el motivo de pérdida');
      if (input.lostReason === 'Otro' && !input.lostNote?.trim()) throw new BadRequestException('Explica el motivo de pérdida');
    }

    const updated = await this.prisma.opportunity.update({
      where: { id: opportunityId },
      data: {
        stageId: stage.id,
        stageEnteredAt: stage.id === opp.stageId ? opp.stageEnteredAt : new Date(),
        value,
        closedAt: stage.kind === 'OPEN' ? null : new Date(),
        lostReason: stage.kind === 'LOST' ? input.lostReason : null,
        lostNote: stage.kind === 'LOST' ? input.lostNote : null,
      },
    });
    if (stage.id !== opp.stageId) {
      await this.events.publish(scope.accountId, 'opportunity.stage_changed', {
        opportunityId,
        personId: opp.personId,
        fromStageId: opp.stageId,
        toStageId: stage.id,
        toStageName: stage.name,
        isQualified: stage.isQualified,
        ownerId: opp.ownerId,
        value,
      });
      if (stage.kind === 'WON') {
        await this.events.publish(scope.accountId, 'opportunity.won', { opportunityId, personId: opp.personId, value, ownerId: opp.ownerId });
        // Quien compra pasa a «Cliente» en la lista de contactos (el equipo puede cambiarlo a mano después).
        await this.prisma.person.updateMany({ where: { id: opp.personId, accountId: scope.accountId, status: { not: 'CUSTOMER' } }, data: { status: 'CUSTOMER', statusChangedAt: new Date() } });
      }
      if (stage.kind === 'LOST') await this.events.publish(scope.accountId, 'opportunity.lost', { opportunityId, reason: input.lostReason });
    }
    await this.audit.log('opportunity.moved', 'Opportunity', opportunityId, { from: opp.stage.name, to: stage.name, value });
    this.realtime.toAccount(scope.accountId, 'opportunity.updated', { id: opportunityId });
    return { ...updated, value: Number(updated.value) };
  }

  async update(opportunityId: string, data: { title?: string; value?: number; ownerId?: string | null }) {
    const { accountId } = TenantContext.current();
    const opp = await this.prisma.opportunity.findFirst({ where: { id: opportunityId, accountId } });
    if (!opp) throw new NotFoundException('Oportunidad no encontrada');
    const updated = await this.prisma.opportunity.update({ where: { id: opportunityId }, data });
    this.realtime.toAccount(accountId, 'opportunity.updated', { id: opportunityId });
    return { ...updated, value: Number(updated.value) };
  }

  // ───────────── Columnas (etapas) desde el tablero ─────────────

  /** Pone las etapas en posiciones 0..n-1 siguiendo el orden dado. */
  private async renumberStages(tx: Pick<PrismaService, 'stage'>, orderedIds: string[]) {
    for (const [position, id] of orderedIds.entries()) await tx.stage.update({ where: { id }, data: { position } });
  }

  /** Columna nueva al final de las abiertas (antes de Ganado y Perdido). */
  /**
   * Agrega una columna. `kind`: oportunidad abierta (con probabilidad de compra; queda antes de las de cierre), venta concretada
   * (WON, 100 %) o venta perdida (LOST, 0 %); las de cierre quedan al final. Puede haber varias de cada una.
   */
  async addStage(pipelineId: string, name: string, probability = 10, kind: 'OPEN' | 'WON' | 'LOST' | 'FREE' = 'OPEN', color?: string) {
    const { accountId } = TenantContext.current();
    const pipeline = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId }, include: { stages: { orderBy: { position: 'asc' } } } });
    if (!pipeline) throw new NotFoundException('Embudo no encontrado');
    await this.prisma.$transaction(async (tx) => {
      const abiertas = pipeline.stages.filter((s) => s.kind === 'OPEN');
      const cierres = pipeline.stages.filter((s) => s.kind !== 'OPEN');
      const data = { accountId, pipelineId, name, position: pipeline.stages.length, staleDays: 7 };
      // FREE = columna libre (de proceso): abierta, sin probabilidad ni dinero a la vista.
      const nueva = await tx.stage.create({
        data:
          kind === 'OPEN'
            ? { ...data, probability, ...(color ? { color } : {}) }
            : kind === 'FREE'
              ? { ...data, probability: 0, flow: true, ...(color ? { color } : {}) }
              : { ...data, kind, probability: kind === 'WON' ? 100 : 0, color: color ?? (kind === 'WON' ? '#16a34a' : '#dc2626') },
      });
      const ids = kind === 'OPEN' || kind === 'FREE' ? [...abiertas.map((s) => s.id), nueva.id, ...cierres.map((s) => s.id)] : [...abiertas.map((s) => s.id), ...cierres.map((s) => s.id), nueva.id];
      await this.renumberStages(tx, ids);
    });
    return this.pipelines();
  }

  /** Nombre, color y probabilidad de compra de una columna. La probabilidad solo se cambia en las abiertas (Ganado y Perdido ya están definidas). */
  async renameStage(stageId: string, input: { name?: string; color?: string; probability?: number }) {
    const { accountId } = TenantContext.current();
    const stage = await this.prisma.stage.findFirst({ where: { id: stageId, accountId }, select: { id: true, kind: true, flow: true } });
    if (!stage) throw new NotFoundException('Columna no encontrada');
    if (input.probability !== undefined && (stage.kind !== 'OPEN' || stage.flow)) throw new BadRequestException('Solo las columnas abiertas de venta tienen probabilidad de compra');
    await this.prisma.stage.update({
      where: { id: stageId },
      data: { ...(input.name ? { name: input.name } : {}), ...(input.color ? { color: input.color } : {}), ...(input.probability !== undefined ? { probability: input.probability } : {}) },
    });
    return this.pipelines();
  }

  /**
   * Quita una columna (cualquiera, también Ganado y Perdido), pero tiene que quedar al menos una columna abierta para recibir
   * contactos nuevos. Si la columna tiene oportunidades: `moveTo` = otra columna abierta (pasan allí) o `'none'` (salen del
   * embudo; el contacto y su chat no se tocan).
   */
  async deleteStage(stageId: string, moveToStageId?: string) {
    const { accountId } = TenantContext.current();
    const stage = await this.prisma.stage.findFirst({ where: { id: stageId, accountId } });
    if (!stage) throw new NotFoundException('Columna no encontrada');
    const hermanas = await this.prisma.stage.findMany({ where: { pipelineId: stage.pipelineId }, orderBy: { position: 'asc' } });
    if (stage.kind === 'OPEN' && hermanas.filter((s) => s.kind === 'OPEN').length <= 1) throw new BadRequestException('El embudo tiene que tener al menos una columna abierta');
    const cuantas = await this.prisma.opportunity.count({ where: { stageId } });
    let destino: string | undefined;
    const sacar = moveToStageId === 'none';
    if (cuantas > 0 && !sacar) {
      const otra = hermanas.find((s) => s.id === moveToStageId && s.id !== stageId && s.kind === 'OPEN');
      if (!otra) throw new BadRequestException(`La columna tiene ${cuantas} ${cuantas === 1 ? 'oportunidad' : 'oportunidades'}: elige a qué columna abierta pasan o sácalas del embudo`);
      destino = otra.id;
    }
    await this.prisma.$transaction(async (tx) => {
      if (destino) await tx.opportunity.updateMany({ where: { stageId }, data: { stageId: destino, stageEnteredAt: new Date(), closedAt: null, lostReason: null, lostNote: null } });
      else if (cuantas > 0) await tx.opportunity.deleteMany({ where: { stageId } });
      await tx.stage.delete({ where: { id: stageId } });
      await this.renumberStages(tx, hermanas.filter((s) => s.id !== stageId).map((s) => s.id));
    });
    await this.audit.log('stage.deleted', 'Stage', stageId, { name: stage.name, count: cuantas, to: destino ?? null, removed: sacar && cuantas > 0 });
    this.realtime.toAccount(accountId, 'opportunity.updated', {});
    return this.pipelines();
  }

  /** Nuevo orden de las columnas del embudo: la lista trae todas sus etapas en el orden elegido. */
  async reorderStages(pipelineId: string, ids: string[]) {
    const { accountId } = TenantContext.current();
    const stages = await this.prisma.stage.findMany({ where: { pipelineId, accountId }, select: { id: true } });
    if (!stages.length) throw new NotFoundException('Embudo no encontrado');
    if (ids.length !== stages.length || new Set(ids).size !== ids.length || !ids.every((id) => stages.some((s) => s.id === id))) throw new BadRequestException('La lista tiene que traer todas las columnas del embudo');
    await this.prisma.$transaction(async (tx) => this.renumberStages(tx, ids));
    this.realtime.toAccount(accountId, 'opportunity.updated', {});
    return this.pipelines();
  }

  /** Pasa las oportunidades elegidas (de cualquier columna del mismo embudo) a una columna abierta. */
  async moveMany(opportunityIds: string[], toStageId: string) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede mover oportunidades');
    const to = await this.prisma.stage.findFirst({ where: { id: toStageId, accountId: scope.accountId } });
    if (!to) throw new NotFoundException('Columna no encontrada');
    if (to.kind !== 'OPEN') throw new BadRequestException('Para cerrar como ganadas o perdidas, muévelas una por una (piden valor o motivo)');
    const where: Prisma.OpportunityWhereInput = { id: { in: opportunityIds }, accountId: scope.accountId, pipelineId: to.pipelineId, stageId: { not: to.id }, ...(isAdvisorScoped(scope) ? { ownerId: scope.userId } : {}) };
    const { count } = await this.prisma.opportunity.updateMany({ where, data: { stageId: to.id, stageEnteredAt: new Date(), closedAt: null, lostReason: null, lostNote: null } });
    await this.audit.log('opportunity.bulk_moved', 'Stage', to.id, { to: to.name, count });
    this.realtime.toAccount(scope.accountId, 'opportunity.updated', {});
    return { moved: count };
  }

  /**
   * Pasa oportunidades de una columna a otra columna abierta: las elegidas (`opportunityIds`) o, sin lista, todas.
   * Con `capture` (Redzy, D2) devuelve además cómo estaba cada una antes —su fecha en la columna, fecha de cierre y motivo de
   * pérdida, que mover borra— y la marca con que quedaron, para poder devolverlas con `restoreMoved`. Se toma la foto y se
   * mueve en el mismo paso: se devuelve exactamente a las que se movieron.
   */
  async moveAllFromStage(stageId: string, toStageId: string, opportunityIds?: string[], capture = false) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede mover oportunidades');
    const from = await this.prisma.stage.findFirst({ where: { id: stageId, accountId: scope.accountId } });
    if (!from) throw new NotFoundException('Columna no encontrada');
    const to = await this.prisma.stage.findFirst({ where: { id: toStageId, pipelineId: from.pipelineId } });
    if (!to || to.id === from.id) throw new BadRequestException('Elige otra columna del mismo embudo');
    if (to.kind !== 'OPEN') throw new BadRequestException('Para cerrar como ganadas o perdidas, muévelas una por una (piden valor o motivo)');
    const where: Prisma.OpportunityWhereInput = { stageId, accountId: scope.accountId, ...(opportunityIds ? { id: { in: opportunityIds } } : {}), ...(isAdvisorScoped(scope) ? { ownerId: scope.userId } : {}) };
    const stamp = new Date();
    const data = { stageId: to.id, stageEnteredAt: stamp, closedAt: null, lostReason: null, lostNote: null };
    let count: number;
    let previous: PreviousStage[] | undefined;
    if (capture) {
      const hecho = await this.prisma.$transaction(async (tx) => {
        const filas = await tx.opportunity.findMany({ where, select: { id: true, stageEnteredAt: true, closedAt: true, lostReason: true, lostNote: true } });
        // Solo las que siguen en la columna de origen: si una persona movió una entre la foto y el cambio, se queda donde la puso.
        const r = await tx.opportunity.updateMany({ where: { id: { in: filas.map((f) => f.id) }, accountId: scope.accountId, stageId }, data });
        return { filas, count: r.count };
      });
      count = hecho.count;
      previous = hecho.filas.map((f) => ({ id: f.id, enteredAt: f.stageEnteredAt.toISOString(), closedAt: f.closedAt?.toISOString() ?? null, lostReason: f.lostReason, lostNote: f.lostNote }));
    } else {
      count = (await this.prisma.opportunity.updateMany({ where, data })).count;
    }
    await this.audit.log('stage.bulk_moved', 'Stage', stageId, { from: from.name, to: to.name, count });
    this.realtime.toAccount(scope.accountId, 'opportunity.updated', {});
    return { moved: count, ...(previous ? { previous, stamp: stamp.toISOString() } : {}) };
  }

  /**
   * Devuelve a su columna las oportunidades que Redzy movió en bloque, con su fecha, fecha de cierre y motivo de pérdida de antes.
   * Solo las que siguen en la columna a la que Redzy las llevó y tal como las dejó (misma marca de entrada): si una persona
   * las movió o las cambió después, se quedan como ella las dejó. Devuelve cuántas volvieron.
   */
  async restoreMoved(input: { fromStageId: string; toStageId: string; stamp: string; previous: PreviousStage[] }): Promise<{ restored: number; blocked?: string }> {
    const { accountId } = TenantContext.current();
    const from = await this.prisma.stage.findFirst({ where: { id: input.fromStageId, accountId }, select: { id: true, name: true } });
    if (!from) return { restored: 0, blocked: 'La columna de donde salieron ya no existe.' };
    const stamp = new Date(input.stamp);
    let restored = 0;
    for (let i = 0; i < input.previous.length; i += 200) {
      const lote = input.previous.slice(i, i + 200);
      let res;
      try {
        res = await this.prisma.$transaction(
          lote.map((p) =>
            this.prisma.opportunity.updateMany({
              where: { id: p.id, accountId, stageId: input.toStageId, stageEnteredAt: stamp },
              data: { stageId: from.id, stageEnteredAt: new Date(p.enteredAt), closedAt: p.closedAt ? new Date(p.closedAt) : null, lostReason: p.lostReason, lostNote: p.lostNote },
            }),
          ),
        );
      } catch (err) {
        // Si ya se devolvieron algunas, se informa lo que se alcanzó a hacer en vez de dejar la acción a medias y sin anotar.
        if (restored > 0) break;
        throw err;
      }
      restored += res.reduce((n, r) => n + r.count, 0);
    }
    if (restored) {
      await this.audit.log('stage.bulk_restored', 'Stage', input.fromStageId, { to: from.name, count: restored });
      this.realtime.toAccount(accountId, 'opportunity.updated', {});
    }
    return { restored };
  }

  // ───────────── Ajustes del embudo ─────────────

  async upsertStages(pipelineId: string, stages: { id?: string; name: string; probability: number; staleDays: number; isQualified?: boolean; color?: string }[]) {
    const { accountId } = TenantContext.current();
    const pipeline = await this.prisma.pipeline.findFirst({ where: { id: pipelineId, accountId }, include: { stages: true } });
    if (!pipeline) throw new NotFoundException('Embudo no encontrado');
    const closing = pipeline.stages.filter((s) => s.kind !== 'OPEN');
    await this.prisma.$transaction(async (tx) => {
      let position = 0;
      for (const s of stages) {
        const existing = pipeline.stages.find((x) => x.id === s.id);
        if (existing?.kind && existing.kind !== 'OPEN') continue; // ganado/perdido se renombran aparte
        if (existing) {
          await tx.stage.update({ where: { id: existing.id }, data: { name: s.name, probability: s.probability, staleDays: s.staleDays, isQualified: s.isQualified ?? false, color: s.color, position } });
        } else {
          await tx.stage.create({ data: { accountId, pipelineId, name: s.name, probability: s.probability, staleDays: s.staleDays, isQualified: s.isQualified ?? false, color: s.color, position } });
        }
        position++;
      }
      for (const c of closing) await tx.stage.update({ where: { id: c.id }, data: { position: position++ } });
    });
    return this.pipelines();
  }

  // ───────────── API para otros módulos ─────────────

  openForPerson(accountId: string, personId: string) {
    return this.prisma.opportunity.findMany({
      where: { accountId, personId },
      include: { stage: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async moveToQualified(accountId: string, personId: string, score?: number) {
    const opp = await this.prisma.opportunity.findFirst({
      where: { accountId, personId, stage: { kind: 'OPEN' } },
      include: { stage: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (!opp) return;
    const qualified = await this.prisma.stage.findFirst({ where: { pipelineId: opp.pipelineId, isQualified: true } });
    if (!qualified || opp.stage.position >= qualified.position) {
      if (score !== undefined) await this.prisma.opportunity.update({ where: { id: opp.id }, data: { score } });
      return;
    }
    await this.prisma.opportunity.update({ where: { id: opp.id }, data: { stageId: qualified.id, stageEnteredAt: new Date(), score } });
    await this.events.publish(accountId, 'opportunity.stage_changed', {
      opportunityId: opp.id,
      personId,
      fromStageId: opp.stageId,
      toStageId: qualified.id,
      toStageName: qualified.name,
      isQualified: true,
      by: 'ai',
    });
    await this.audit.logFor(accountId, null, 'opportunity.moved', 'Opportunity', opp.id, { from: opp.stage.name, to: qualified.name }, { kind: 'AI' });
    this.realtime.toAccount(accountId, 'opportunity.updated', { id: opp.id });
  }

  async moveByStageName(accountId: string, opportunityId: string, stageName: string, origin?: AuditOrigin) {
    const opp = await this.prisma.opportunity.findFirst({ where: { id: opportunityId, accountId }, include: { stage: { select: { name: true } } } });
    if (!opp) return;
    const stage = await this.prisma.stage.findFirst({ where: { pipelineId: opp.pipelineId, name: stageName, kind: 'OPEN' } });
    if (!stage || stage.id === opp.stageId) return;
    await this.prisma.opportunity.update({ where: { id: opp.id }, data: { stageId: stage.id, stageEnteredAt: new Date() } });
    await this.events.publish(accountId, 'opportunity.stage_changed', { opportunityId, fromStageId: opp.stageId, toStageId: stage.id, toStageName: stage.name, by: 'automation' });
    if (origin) await this.audit.logFor(accountId, null, 'opportunity.moved', 'Opportunity', opp.id, { from: opp.stage.name, to: stage.name }, origin);
    this.realtime.toAccount(accountId, 'opportunity.updated', { id: opportunityId });
  }

  async setOwnerForConversation(accountId: string, conversationId: string, ownerId: string) {
    await this.prisma.opportunity.updateMany({ where: { accountId, conversationId, closedAt: null }, data: { ownerId } });
  }

  /** Cada conversación nueva nace con su oportunidad vinculada al chat, con la foto de atribución. */
  @OnEvent(onDomain('conversation.created'))
  async onConversationCreated(e: DomainEventEnvelope<{ conversationId: string; personId: string; referral: Record<string, unknown> | null }>) {
    // Sin ningún embudo (la cuenta los borró todos) no hay dónde poner la oportunidad: el chat nace igual.
    if (!(await this.prisma.pipeline.count({ where: { accountId: e.accountId } }))) return;
    const person = await this.prisma.person.findUnique({ where: { id: e.payload.personId }, select: { name: true } });
    const referral = e.payload.referral;
    // El chat va al embudo del número por el que escribió; si ese número no tiene embudo, al principal.
    const chat = await this.prisma.conversation.findUnique({ where: { id: e.payload.conversationId }, select: { channelId: true } });
    const delNumero = chat ? await this.prisma.pipeline.findFirst({ where: { accountId: e.accountId, channelId: chat.channelId }, select: { id: true } }) : null;
    // Sin embudo para ese número, va a un embudo que no sea de ningún número (el principal si lo es); si no hay, no entra a ninguno.
    const destino = delNumero ?? (await this.prisma.pipeline.findFirst({ where: { accountId: e.accountId, channelId: null }, orderBy: [{ isDefault: 'desc' }, { position: 'asc' }], select: { id: true } }));
    if (!destino) return;
    // Una persona está una sola vez (abierta) en cada embudo: si ya está en este, no se duplica.
    const open = await this.prisma.opportunity.count({ where: { accountId: e.accountId, personId: e.payload.personId, pipelineId: destino.id, closedAt: null } });
    if (open > 0) return;
    await this.createForSystem(e.accountId, {
      pipelineId: destino.id,
      personId: e.payload.personId,
      conversationId: e.payload.conversationId,
      title: person?.name ?? 'Nuevo lead',
      attribution: referral ? { ctwa_clid: referral.ctwa_clid, ad_id: referral.source_id, headline: referral.headline } : null,
    });
  }

  @OnEvent(IDENTITY_MERGING, { promisify: true })
  async onMerge(e: IdentityMergingEvent) {
    await this.prisma.opportunity.updateMany({ where: { accountId: e.accountId, personId: e.absorbedId }, data: { personId: e.keepId } });
  }
}
