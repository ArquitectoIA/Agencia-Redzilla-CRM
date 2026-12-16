import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { Prisma } from '../../generated/prisma/client.js';
import { noEsChatSilencioso, noEsChatSilenciosoSql } from '../inbox/silent-chat.js';
import { env } from '../../config/env.js';
import { rangoDelPeriodo, type InformePeriodo, type RangoDePeriodo } from './period.js';

function pctChange(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * Informes: cada cifra trae el periodo anterior y su variación.
 * Lee de varios módulos en modo solo lectura (read-model del monolito).
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(period: InformePeriodo = '30d') {
    const scope = TenantContext.current();
    const { accountId } = scope;
    // El asesor ve solo lo suyo: el filtro se aplica aquí, en el servidor, nunca en la pantalla.
    const soloLoSuyo = scope.role === 'ADVISOR';
    const convMine = soloLoSuyo ? { assigneeId: scope.userId } : {};
    const oppMine = soloLoSuyo ? { ownerId: scope.userId } : {};
    const personMine = soloLoSuyo ? { ownerId: scope.userId } : {};
    const convSql = soloLoSuyo ? Prisma.sql`AND "assigneeId" = ${scope.userId}` : Prisma.empty;
    const convSqlAliased = soloLoSuyo ? Prisma.sql`AND "Conversation"."assigneeId" = ${scope.userId}` : Prisma.empty;

    const account = await this.prisma.account.findUniqueOrThrow({
      where: { id: accountId },
      select: { monthlySalesGoal: true, currency: true, timezone: true, plan: true },
    });
    const r = rangoDelPeriodo(period, account.timezone);
    const { from, to, prevFrom, prevTo } = r;
    const monthStart = new Date(to.getFullYear(), to.getMonth(), 1);

    const win = (gte: Date, lt: Date) => ({ gte, lt });
    const [contacts, prevContacts, conversations, prevConversations] = await Promise.all([
      this.prisma.person.count({ where: { accountId, createdAt: win(from, to), mergedIntoId: null, ...personMine } }),
      this.prisma.person.count({ where: { accountId, createdAt: win(prevFrom, prevTo), mergedIntoId: null, ...personMine } }),
      this.prisma.conversation.count({ where: { accountId, createdAt: win(from, to), ...convMine, ...noEsChatSilencioso } }),
      this.prisma.conversation.count({ where: { accountId, createdAt: win(prevFrom, prevTo), ...convMine, ...noEsChatSilencioso } }),
    ]);

    const frt = async (gte: Date, lt: Date) => {
      const rows = await this.prisma.$queryRaw<{ avg: number | null }[]>`
        SELECT AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")) / 60)::float AS avg
        FROM "Conversation" WHERE "accountId" = ${accountId} AND "firstResponseAt" IS NOT NULL ${convSql}
        AND "createdAt" >= ${gte} AND "createdAt" < ${lt}`;
      return rows[0]?.avg ? Math.round(rows[0].avg * 10) / 10 : null;
    };
    const [firstResponse, prevFirstResponse] = await Promise.all([frt(from, to), frt(prevFrom, prevTo)]);

    const won = async (gte: Date, lt: Date) => {
      const agg = await this.prisma.opportunity.aggregate({
        where: { accountId, ...oppMine, stage: { kind: 'WON' }, closedAt: { gte, lt } },
        _sum: { value: true },
        _count: { _all: true },
      });
      return { value: Number(agg._sum.value ?? 0), count: agg._count._all };
    };
    const [wonPeriod, wonPrev, wonMonth] = await Promise.all([won(from, to), won(prevFrom, prevTo), won(monthStart, to)]);

    const openOpps = await this.prisma.opportunity.findMany({
      where: { accountId, ...oppMine, stage: { kind: 'OPEN', flow: false } },
      select: { value: true, stage: { select: { probability: true } } },
    });
    const pipelineValue = openOpps.reduce((s, o) => s + Number(o.value), 0);
    const expectedValue = Math.round(openOpps.reduce((s, o) => s + (Number(o.value) * o.stage.probability) / 100, 0));

    // Dónde se pierde la venta: de las oportunidades que entraron en el periodo, en qué etapa está cada una hoy.
    const funnel = await this.prisma.stage.findMany({
      where: { accountId, pipeline: { isDefault: true } },
      orderBy: { position: 'asc' },
      select: { id: true, name: true, kind: true, color: true },
    });
    const funnelRows = await this.prisma.opportunity.groupBy({
      by: ['stageId'],
      where: { accountId, ...oppMine, createdAt: win(from, to) },
      _sum: { value: true },
      _count: { _all: true },
    });

    const daily = await this.prisma.$queryRaw<{ day: Date; inbound: bigint; outbound: bigint }[]>`
      SELECT date_trunc('day', "createdAt" AT TIME ZONE ${account.timezone}) AS day,
        COUNT(*) FILTER (WHERE direction = 'INBOUND') AS inbound,
        COUNT(*) FILTER (WHERE direction = 'OUTBOUND' AND type <> 'NOTE') AS outbound
      FROM "Message" WHERE "accountId" = ${accountId} AND "createdAt" >= ${from} AND "createdAt" < ${to}
        AND EXISTS (SELECT 1 FROM "Conversation" WHERE "Conversation"."id" = "Message"."conversationId" AND "Conversation"."accountId" = ${accountId} ${convSqlAliased} AND ${noEsChatSilenciosoSql})
      GROUP BY 1 ORDER BY 1`;

    const sources = await this.prisma.$queryRaw<{ source: string; conversations: bigint }[]>`
      SELECT COALESCE(referral->>'headline', CASE WHEN referral IS NULL THEN 'Directo / orgánico' ELSE 'Anuncio' END) AS source,
             COUNT(*) AS conversations
      FROM "Conversation" WHERE "accountId" = ${accountId} AND "createdAt" >= ${from} AND "createdAt" < ${to} ${convSql}
        AND ${noEsChatSilenciosoSql}
      GROUP BY 1 ORDER BY 2 DESC LIMIT 8`;

    return {
      period: { key: r.period, days: r.days, from, to },
      currency: account.currency,
      kpis: {
        newContacts: { value: contacts, change: pctChange(contacts, prevContacts) },
        conversations: { value: conversations, change: pctChange(conversations, prevConversations) },
        firstResponseMinutes: { value: firstResponse, previous: prevFirstResponse },
        wonValue: { value: wonPeriod.value, count: wonPeriod.count, change: pctChange(wonPeriod.value, wonPrev.value) },
        conversionRate: { value: conversations ? Math.round((wonPeriod.count / conversations) * 1000) / 10 : 0 },
      },
      goal: {
        target: soloLoSuyo || !account.monthlySalesGoal ? null : Number(account.monthlySalesGoal),
        achieved: wonMonth.value,
        expected: expectedValue,
      },
      pipeline: { openValue: pipelineValue, expectedValue, openCount: openOpps.length },
      funnel: funnel.map((s) => {
        const row = funnelRows.find((v) => v.stageId === s.id);
        return { stageId: s.id, name: s.name, kind: s.kind, color: s.color, count: row?._count._all ?? 0, value: Number(row?._sum.value ?? 0) };
      }),
      daily: daily.map((d) => ({ day: d.day.toISOString().slice(0, 10), inbound: Number(d.inbound), outbound: Number(d.outbound) })),
      // Lo que hicieron la IA y Redzy es de toda la cuenta: un asesor no lo ve (no hay nada «suyo» que filtrar).
      ai: soloLoSuyo ? null : await this.aiBlock(accountId, account.plan, r),
      redzy: soloLoSuyo ? null : this.redzyBlock(),
      sources: sources.map((s) => ({ source: s.source, conversations: Number(s.conversations) })),
    };
  }

  /**
   * Lo que hizo la IA en el periodo.
   * «Resuelto sin humano»: chat que ya se resolvió, donde la IA respondió y nunca entró un asesor (ni respondió uno ni se pasó a humano).
   * El uso se da como porcentaje de la IA incluida del plan (llamadas del periodo contra el tope diario × los días): sin dólares ni tokens.
   */
  private async aiBlock(accountId: string, plan: string, r: RangoDePeriodo) {
    const { from, to } = r;
    const [resolved, handedOff, callsUsed, capRow, ownKeySteps] = await Promise.all([
      this.prisma.conversation.count({
        where: {
          accountId,
          createdAt: { gte: from, lt: to },
          status: 'RESOLVED',
          assigneeId: null,
          aiState: { not: 'HANDED_OFF' },
          AND: [noEsChatSilencioso],
          messages: { some: { senderType: 'AI' }, none: { senderType: 'USER' } },
        },
      }),
      this.prisma.conversation.count({ where: { accountId, createdAt: { gte: from, lt: to }, aiState: 'HANDED_OFF', ...noEsChatSilencioso } }),
      this.prisma.aiUsage.count({ where: { accountId, usesPlatformKey: true, countsForCap: true, success: true, createdAt: { gte: from, lt: to } } }),
      this.prisma.planAiCap.findUnique({ where: { plan } }),
      this.prisma.aiProviderStep.findMany({ where: { accountId, role: 'ATENCION', enabled: true }, select: { apiKey: true } }),
    ]);
    const dailyCap = capRow?.dailyCap ?? env().AI_PLATFORM_DAILY_CAP;
    const allowed = dailyCap * r.days;
    const ownKeys = ownKeySteps.some((p) => !!p.apiKey);
    return {
      resolvedWithoutHuman: resolved,
      handedOff,
      usage: {
        callsUsed,
        callsAllowed: allowed,
        // Con llave propia la IA no gasta la incluida del plan: no hay porcentaje que mostrar.
        percentOfPlan: ownKeys ? null : allowed <= 0 ? 100 : Math.min(100, Math.round((callsUsed / allowed) * 100)),
        ownKeys,
      },
    };
  }

  /** Tareas hechas por Redzy. Salen del registro de D2 (aún no está en desarrollo); hasta entonces el bloque se muestra sin cifra. */
  private redzyBlock() {
    return { available: false as const, tasksDone: 0 };
  }

  /** Rendimiento del equipo: tiempos, conversaciones, ventas y puntaje de atención por asesor. El asesor solo se ve a sí mismo. */
  async team(period: InformePeriodo = '30d') {
    const scope = TenantContext.current();
    const { accountId } = scope;
    const account = await this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { timezone: true } });
    const { from, to } = rangoDelPeriodo(period, account.timezone);
    const members = await this.prisma.membership.findMany({
      where: { accountId, isActive: true, role: { in: ['ADVISOR', 'MANAGER'] }, ...(scope.role === 'ADVISOR' ? { userId: scope.userId } : {}) },
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    });
    const rows = await Promise.all(
      members.map(async (m) => {
        const [convs, frt, won, breaches] = await Promise.all([
          this.prisma.conversation.count({ where: { accountId, assigneeId: m.userId, createdAt: { gte: from, lt: to } } }),
          this.prisma.$queryRaw<{ avg: number | null }[]>`
            SELECT AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")) / 60)::float AS avg FROM "Conversation"
            WHERE "accountId" = ${accountId} AND "assigneeId" = ${m.userId} AND "firstResponseAt" IS NOT NULL AND "createdAt" >= ${from} AND "createdAt" < ${to}`,
          this.prisma.opportunity.aggregate({ where: { accountId, ownerId: m.userId, stage: { kind: 'WON' }, closedAt: { gte: from, lt: to } }, _sum: { value: true }, _count: { _all: true } }),
          this.prisma.assignmentLog.count({ where: { accountId, fromUserId: m.userId, reason: 'SLA_BREACH', createdAt: { gte: from, lt: to } } }),
        ]);
        return {
          userId: m.userId,
          name: m.user.name,
          avatarUrl: m.user.avatarUrl,
          presence: m.presence,
          attentionScore: m.attentionScore,
          conversations: convs,
          firstResponseMinutes: frt[0]?.avg ? Math.round(frt[0].avg * 10) / 10 : null,
          wonCount: won._count._all,
          wonValue: Number(won._sum.value ?? 0),
          slaBreaches: breaches,
        };
      }),
    );
    return rows.sort((a, b) => b.wonValue - a.wonValue);
  }

  /** «Requiere su atención» del gerente y «Mi día» del asesor. */
  async attention() {
    const scope = TenantContext.current();
    const { accountId } = scope;
    const mine = scope.role === 'ADVISOR' ? { assigneeId: scope.userId } : {};
    const now = new Date();
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const sla = await this.prisma.account.findUnique({ where: { id: accountId }, select: { slaEnabled: true } });
    const slaEncendido = sla?.slaEnabled !== false;
    const [overdueConversations, unassigned, overdueTasks, todayTasks, staleOpps, unanswered] = await Promise.all([
      slaEncendido
        ? this.prisma.conversation.findMany({
            where: { accountId, ...mine, slaDueAt: { lt: now }, status: 'OPEN' },
            select: { id: true, slaDueAt: true, person: { select: { name: true } }, assigneeId: true },
            take: 10,
          })
        : Promise.resolve([]),
      scope.role === 'ADVISOR'
        ? Promise.resolve([])
        : this.prisma.conversation.findMany({
            where: { accountId, status: 'OPEN', assigneeId: null },
            select: { id: true, lastMessageAt: true, person: { select: { name: true } } },
            take: 10,
          }),
      this.prisma.task.findMany({
        where: { accountId, status: 'OPEN', dueAt: { lt: now }, ...(scope.role === 'ADVISOR' ? { assigneeId: scope.userId } : {}) },
        orderBy: { dueAt: 'asc' },
        take: 10,
        include: { person: { select: { name: true } } },
      }),
      this.prisma.task.findMany({
        where: { accountId, status: 'OPEN', dueAt: { gte: now, lte: endOfDay }, ...(scope.role === 'ADVISOR' ? { assigneeId: scope.userId } : {}) },
        orderBy: { dueAt: 'asc' },
        take: 10,
        include: { person: { select: { name: true } } },
      }),
      this.prisma.$queryRaw<{ id: string; title: string; days: number; stage: string }[]>`
        SELECT o.id, o.title, EXTRACT(DAY FROM now() - o."stageEnteredAt")::int AS days, s.name AS stage
        FROM "Opportunity" o JOIN "Stage" s ON s.id = o."stageId"
        WHERE o."accountId" = ${accountId} AND s.kind = 'OPEN' AND o."closedAt" IS NULL
          AND o."stageEnteredAt" < now() - (s."staleDays" || ' days')::interval
          ${scope.role === 'ADVISOR' ? Prisma.sql`AND o."ownerId" = ${scope.userId}` : Prisma.empty}
        ORDER BY o."stageEnteredAt" ASC LIMIT 10`.catch(() => []),
      this.prisma.conversation.count({ where: { accountId, ...mine, awaitingSince: { not: null }, status: 'OPEN' } }),
    ]);
    return { overdueConversations, unassigned, overdueTasks, todayTasks, staleOpportunities: staleOpps, unansweredCount: unanswered };
  }
}
