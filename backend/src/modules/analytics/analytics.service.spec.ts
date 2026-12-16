import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from './analytics.service.js';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';

/**
 * G1 · Informes básicos. Se prueba con un doble de Prisma que anota cada consulta: lo que importa aquí es QUÉ se pregunta
 * (cuenta, periodo, asesor), no la base. Las cifras reales contra Postgres las cubre la prueba e2e de analytics.
 */

const CUENTA = 'cuenta-A';
const OTRA = 'cuenta-B';
const ASESOR = 'user-asesor';

const owner: TenantScope = { accountId: CUENTA, userId: 'user-owner', role: 'OWNER' } as TenantScope;
const asesor: TenantScope = { accountId: CUENTA, userId: ASESOR, role: 'ADVISOR' } as TenantScope;

function armar(opts: { dailyCap?: number | null; ownKey?: boolean; llamadas?: number } = {}) {
  const conv = { count: vi.fn(async (_a: any) => 3) };
  const opp = {
    aggregate: vi.fn(async (_a: any) => ({ _sum: { value: 0 }, _count: { _all: 0 } })),
    findMany: vi.fn(async (_a: any) => []),
    groupBy: vi.fn(async (_a: any) => [{ stageId: 's1', _count: { _all: 2 }, _sum: { value: 500 } }]),
  };
  const prisma = {
    person: { count: vi.fn(async (_a: any) => 1) },
    conversation: conv,
    opportunity: opp,
    stage: { findMany: vi.fn(async (_a: any) => [{ id: 's1', name: 'Nuevo', kind: 'OPEN', color: null }, { id: 's2', name: 'Ganado', kind: 'WON', color: null }]) },
    account: { findUniqueOrThrow: vi.fn(async (_a: any) => ({ monthlySalesGoal: 1000, currency: 'COP', timezone: 'America/Bogota', plan: 'PRO' })) },
    aiUsage: { count: vi.fn(async (_a: any) => opts.llamadas ?? 0) },
    planAiCap: { findUnique: vi.fn(async (_a: any) => (opts.dailyCap === null ? null : { dailyCap: opts.dailyCap ?? 100 })) },
    aiProviderStep: { findMany: vi.fn(async (_a: any) => (opts.ownKey ? [{ apiKey: 'cifrada' }] : [])) },
    membership: {
      findMany: vi.fn(async (_a: any) => [
        { userId: ASESOR, role: 'ADVISOR', presence: 'ONLINE', attentionScore: 80, user: { name: 'Ana', avatarUrl: null } },
      ]),
    },
    assignmentLog: { count: vi.fn(async (_a: any) => 0) },
    $queryRaw: vi.fn(async (..._a: any[]) => []),
  };
  return { svc: new AnalyticsService(prisma as never), prisma };
}

const como = <T>(scope: TenantScope, fn: () => Promise<T>) => TenantContext.run(scope, fn);

/** Valores que viajan en una consulta SQL, incluidos los de los trozos `Prisma.sql` anidados. */
const valores = (llamada: any[]): unknown[] =>
  llamada.slice(1).flatMap((v) => (v && typeof v === 'object' && Array.isArray(v.values) ? valores([null, ...v.values]) : [v]));

/** Todos los filtros `where` que recibió un doble, aplanados. */
const wheres = (fn: { mock: { calls: any[][] } }) => fn.mock.calls.map((c) => c[0]?.where);

describe('AnalyticsService.overview (G1)', () => {
  it('«resueltas sin humano» pide chats resueltos donde la IA respondió y nunca un asesor, ni abiertos ni pasados a humano', async () => {
    const { svc, prisma } = armar();
    await como(owner, () => svc.overview('7d'));
    const donde = wheres(prisma.conversation.count).find((w) => w.status === 'RESOLVED');
    expect(donde).toMatchObject({
      accountId: CUENTA,
      status: 'RESOLVED',
      assigneeId: null,
      aiState: { not: 'HANDED_OFF' },
      messages: { some: { senderType: 'AI' }, none: { senderType: 'USER' } },
    });
  });

  it('el embudo cuenta solo las oportunidades que entraron en el periodo', async () => {
    const { svc, prisma } = armar();
    const o = await como(owner, () => svc.overview('today'));
    const donde = prisma.opportunity.groupBy.mock.calls[0][0].where;
    expect(donde.accountId).toBe(CUENTA);
    expect(donde.createdAt.gte).toEqual(o.period.from);
    expect(donde.createdAt.lt).toEqual(o.period.to);
    expect(o.funnel).toEqual([
      expect.objectContaining({ stageId: 's1', count: 2, value: 500 }),
      expect.objectContaining({ stageId: 's2', count: 0, value: 0 }),
    ]);
  });

  it('«hoy» no son 24 horas: empieza a la medianoche de la zona de la cuenta', async () => {
    const { svc } = armar();
    const o = await como(owner, () => svc.overview('today'));
    expect(o.period.key).toBe('today');
    expect(o.period.days).toBe(1);
    expect(o.period.to.getTime() - o.period.from.getTime()).toBeLessThan(24 * 3_600_000);
    // medianoche de Bogotá = 05:00 UTC
    expect(o.period.from.getUTCHours()).toBe(5);
    expect(o.period.from.getUTCMinutes()).toBe(0);
  });

  it('los costos salen como porcentaje del plan, sin dólares: 70 llamadas de 700 posibles en 7 días = 10 %', async () => {
    const { svc } = armar({ dailyCap: 100, llamadas: 70 });
    const o = await como(owner, () => svc.overview('7d'));
    expect(o.ai?.usage).toEqual({ callsUsed: 70, callsAllowed: 700, percentOfPlan: 10, ownKeys: false });
    expect(JSON.stringify(o)).not.toMatch(/costUsd|costPerConversation/);
  });

  it('el porcentaje nunca pasa de 100 %', async () => {
    const { svc } = armar({ dailyCap: 10, llamadas: 999 });
    const o = await como(owner, () => svc.overview('today'));
    expect(o.ai?.usage.percentOfPlan).toBe(100);
  });

  it('con llave propia no hay porcentaje: la IA no gasta la incluida', async () => {
    const { svc } = armar({ ownKey: true, llamadas: 5 });
    const o = await como(owner, () => svc.overview('30d'));
    expect(o.ai?.usage.percentOfPlan).toBeNull();
    expect(o.ai?.usage.ownKeys).toBe(true);
  });

  it('el bloque de Redzy avisa que aún no hay registro (D2) y no inventa cifras', async () => {
    const { svc } = armar();
    const o = await como(owner, () => svc.overview('30d'));
    expect(o.redzy).toEqual({ available: false, tasksDone: 0 });
  });

  it('otra cuenta no entra: toda consulta lleva la cuenta del que pregunta y ninguna la otra', async () => {
    const { svc, prisma } = armar();
    await como(owner, () => svc.overview('30d'));
    for (const modelo of [prisma.person.count, prisma.conversation.count, prisma.opportunity.aggregate, prisma.opportunity.findMany, prisma.opportunity.groupBy, prisma.stage.findMany, prisma.aiUsage.count, prisma.aiProviderStep.findMany]) {
      for (const w of wheres(modelo as never)) expect(w.accountId).toBe(CUENTA);
    }
    for (const llamada of prisma.$queryRaw.mock.calls) {
      expect(valores(llamada)).toContain(CUENTA);
      expect(valores(llamada)).not.toContain(OTRA);
    }
    expect(prisma.account.findUniqueOrThrow.mock.calls[0][0].where.id).toBe(CUENTA);
  });

  it('el asesor ve solo lo suyo: sus chats, sus oportunidades y sus contactos, y no ve el bloque de IA ni Redzy', async () => {
    const { svc, prisma } = armar();
    const o = await como(asesor, () => svc.overview('30d'));
    for (const w of wheres(prisma.conversation.count)) expect(w.assigneeId).toBe(ASESOR);
    for (const w of [...wheres(prisma.opportunity.aggregate), ...wheres(prisma.opportunity.findMany), ...wheres(prisma.opportunity.groupBy)]) expect(w.ownerId).toBe(ASESOR);
    for (const w of wheres(prisma.person.count)) expect(w.ownerId).toBe(ASESOR);
    // las consultas SQL llevan también el filtro por asesor
    for (const llamada of prisma.$queryRaw.mock.calls) expect(valores(llamada)).toContain(ASESOR);
    expect(o.ai).toBeNull();
    expect(o.redzy).toBeNull();
    expect(prisma.aiUsage.count).not.toHaveBeenCalled();
    expect(o.goal.target).toBeNull();
  });

  it('el dueño no filtra por asesor', async () => {
    const { svc, prisma } = armar();
    await como(owner, () => svc.overview('30d'));
    for (const w of wheres(prisma.opportunity.groupBy)) expect(w).not.toHaveProperty('ownerId');
    for (const w of wheres(prisma.person.count)) expect(w).not.toHaveProperty('ownerId');
  });
});

describe('AnalyticsService.team (G1)', () => {
  it('el asesor solo se ve a sí mismo; el dueño ve a todo el equipo', async () => {
    const a = armar();
    await como(asesor, () => a.svc.team('7d'));
    expect(a.prisma.membership.findMany.mock.calls[0][0].where).toMatchObject({ accountId: CUENTA, userId: ASESOR });

    const b = armar();
    await como(owner, () => b.svc.team('7d'));
    expect(b.prisma.membership.findMany.mock.calls[0][0].where).not.toHaveProperty('userId');
    expect(b.prisma.membership.findMany.mock.calls[0][0].where.accountId).toBe(CUENTA);
  });

  it('respeta el periodo: todas las consultas del equipo acotan por fecha de inicio y fin', async () => {
    const { svc, prisma } = armar();
    await como(owner, () => svc.team('today'));
    const w = wheres(prisma.conversation.count)[0];
    expect(w.createdAt.gte).toBeInstanceOf(Date);
    expect(w.createdAt.lt).toBeInstanceOf(Date);
  });
});
