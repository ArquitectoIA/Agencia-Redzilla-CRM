import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * P2-3: «Vencidas» incluye los chats que pasaron su plazo de resolución, solo si la cuenta lo configuró; y cada chat que
 * sale en la lista o en el detalle trae la hora límite de resolución para mostrarla.
 */
const como = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
const AHORA = new Date('2026-12-03T12:00:00.000Z');

function setup(slaResolutionHours: number | null, conversaciones: Record<string, unknown>[] = []) {
  const count = vi.fn(async (_args: Record<string, unknown>) => 0);
  const prisma = {
    conversation: { count, findMany: vi.fn(async () => conversaciones) },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
    message: { groupBy: vi.fn(async () => []) },
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours })) },
    membership: { findFirst: vi.fn(async () => ({ createdAt: new Date(0) })) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  return { service, count, prisma };
}

const dondeDeVencidas = (count: ReturnType<typeof setup>['count']) =>
  JSON.stringify(count.mock.calls.map(([a]) => (a as { where: unknown }).where).find((w) => JSON.stringify(w).includes('slaDueAt')));

describe('«Vencidas» y el plazo de resolución', () => {
  it('con política de resolución, suma los chats abiertos hace más horas que el plazo', async () => {
    vi.useFakeTimers({ now: AHORA });
    try {
      const { service, count } = setup(24);
      await como(() => service.counts());
      const donde = dondeDeVencidas(count);
      expect(donde).toContain('"slaDueAt"');
      expect(donde).toContain('"createdAt":{"lt":"2026-12-02T12:00:00.000Z"}');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sin política de resolución, «Vencidas» sigue siendo solo por plazo de respuesta', async () => {
    const { service, count } = setup(null);
    await como(() => service.counts());
    expect(dondeDeVencidas(count)).not.toContain('createdAt');
  });
});

describe('Tiempos de respuesta apagados', () => {
  const apagado = (conversaciones: Record<string, unknown>[] = []) => {
    const con = setup(24, conversaciones);
    con.prisma.account.findUnique = vi.fn(async () => ({ slaEnabled: false, slaResolutionHours: 24 })) as never;
    return con;
  };

  it('«Vencidas» queda vacía: ni consulta por plazos ni cuenta nada', async () => {
    const { service, count } = apagado();
    const res = await como(() => service.counts());
    expect(res.overdue).toBe(0);
    const donde = count.mock.calls.map(([a]) => JSON.stringify((a as { where: unknown }).where));
    expect(donde.some((w) => w.includes('slaDueAt'))).toBe(false);
    expect(donde.some((w) => w.includes('"id":{"in":[]}'))).toBe(true);
  });

  it('la lista no trae hora límite de respuesta ni de resolución', async () => {
    const abierta = new Date('2026-12-02T09:00:00.000Z');
    const chat = { id: 'c1', status: 'OPEN', createdAt: abierta, slaDueAt: new Date('2026-12-02T09:05:00.000Z'), messages: [], person: { id: 'p1', identifiers: [], tags: [] }, channel: {} };
    const { service } = apagado([chat]);
    const [item] = (await como(() => service.list({}))).items as unknown as { slaDueAt: Date | null; resolutionDueAt: Date | null }[];
    expect(item.slaDueAt).toBeNull();
    expect(item.resolutionDueAt).toBeNull();
  });
});

describe('Hora límite de resolución en cada chat', () => {
  it('la lista la trae calculada con las horas de la cuenta, y sin política va vacía', async () => {
    const abierta = new Date('2026-12-02T09:00:00.000Z');
    const chat = { id: 'c1', status: 'OPEN', createdAt: abierta, messages: [], person: { id: 'p1', identifiers: [], tags: [] }, channel: {} };
    const con = setup(24, [chat]);
    const [item] = (await como(() => con.service.list({}))).items as unknown as { resolutionDueAt: Date | null }[];
    expect(item.resolutionDueAt?.toISOString()).toBe('2026-12-03T09:00:00.000Z');
    const sin = setup(null, [chat]);
    const [vacio] = (await como(() => sin.service.list({}))).items as unknown as { resolutionDueAt: Date | null }[];
    expect(vacio.resolutionDueAt).toBeNull();
  });
});
