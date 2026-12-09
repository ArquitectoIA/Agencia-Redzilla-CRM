import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService, MAX_PINNED } from './inbox.service.js';

/**
 * P0-4 (D6): lo leído y lo fijado son personales de cada asesor. «No leído» se calcula por persona contando los mensajes
 * entrantes posteriores a su última lectura; el contador compartido de la conversación ya no se muestra.
 */
const SINCE = new Date('2026-01-01T00:00:00Z');
const READ_AT = new Date('2026-06-01T12:00:00Z');

interface Fake {
  conversations?: Record<string, unknown>[];
  pinnedConversations?: Record<string, unknown>[];
  states?: Record<string, unknown>[];
  groups?: { conversationId: string; n: number }[];
  unreadIds?: string[];
  pinnedCount?: number;
  found?: Record<string, unknown> | null;
}

function setup(f: Fake = {}) {
  const conversationFindMany = vi.fn(async (args: Record<string, any>) => {
    if (args.distinct) return [];
    // La consulta de fijadas pide solo ids concretos; la principal excluye esos ids.
    const where = JSON.stringify(args.where ?? {});
    return where.includes('"in":') && !where.includes('notIn') && f.pinnedConversations ? f.pinnedConversations : (f.conversations ?? []);
  });
  const stateFindMany = vi.fn(async (args: Record<string, any>) => {
    if (args.where?.pinnedAt) return (f.states ?? []).filter((s) => s.pinnedAt);
    return f.states ?? [];
  });
  const upsert = vi.fn(async (_args: Record<string, unknown>) => ({}));
  const conversationFindFirst = vi.fn(async (_args: Record<string, unknown>) => (f.found === undefined ? null : f.found));
  const count = vi.fn(async (_args: Record<string, unknown>) => 0);
  const stateCount = vi.fn(async (_args: Record<string, unknown>) => f.pinnedCount ?? 0);
  // La consulta de «archivadas» también pasa por aquí: en estas pruebas no hay ninguna archivada.
  // También pasan por aquí el conteo de la lista (COUNT) y la vista «No leídas» (ids); la de «archivadas» no tiene ninguna.
  const queryRaw = vi.fn(async (...args: unknown[]) => {
    const texto = JSON.stringify(args);
    if (texto.includes('archivedAt')) return [];
    if (texto.includes('COUNT(*)')) return f.groups ?? [];
    return (f.unreadIds ?? []).map((id) => ({ id }));
  });
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: conversationFindMany, findFirst: conversationFindFirst, count },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: stateFindMany, upsert, count: stateCount },
    membership: { findFirst: vi.fn(async () => ({ createdAt: SINCE })) },
    $queryRaw: queryRaw,
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>, role: 'ADMIN' | 'ADVISOR' = 'ADMIN') =>
    TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, as, conversationFindMany, upsert, queryRaw, realtime, stateCount, count };
}
const conv = (id: string, extra: Record<string, unknown> = {}) => ({ id, accountId: 'acc-1', unreadCount: 9, messages: [], channel: { type: 'WHATSAPP', status: 'CONNECTED' }, person: { identifiers: [] }, ...extra });

describe('No leídos por asesor', () => {
  it('cuenta los mensajes entrantes posteriores a la última lectura de ESTA persona y ignora el contador compartido', async () => {
    const { service, as, queryRaw } = setup({
      conversations: [conv('c1'), conv('c2')],
      states: [{ conversationId: 'c1', lastReadAt: READ_AT, markedUnread: false, pinnedAt: null }],
      groups: [{ conversationId: 'c1', n: 2 }],
    });
    const page = await as(() => service.list({}));
    expect(page.items.map((i) => [i.id, i.unreadCount])).toEqual([['c1', 2], ['c2', 0]]);
    const conteo = queryRaw.mock.calls.filter((c) => JSON.stringify(c).includes('COUNT(*)'));
    expect(conteo).toHaveLength(1);
    const sql = conteo[0][0] as { strings: string[]; values: unknown[] };
    const texto = sql.strings.join('?');
    // Solo mensajes del cliente (sin notas), de esta cuenta, de las conversaciones de la página y de ESTA persona.
    expect(texto).toContain(`"direction" = 'INBOUND' AND m."type" <> 'NOTE'`);
    expect(sql.values).toEqual(expect.arrayContaining(['u1', 'acc-1', 'c1', 'c2']));
    // Sin registro de lectura, desde que la persona entró al equipo (no hereda el histórico); con registro, desde su lectura (COALESCE en el SQL).
    expect(texto).toContain(`COALESCE(s."lastReadAt", `);
    expect(sql.values).toContainEqual(SINCE);
    // Y la regla de la IA: lo que la IA contestó no cuenta, salvo que el chat esté entregado a una persona.
    expect(texto).toContain(`a."senderType" = 'AI'`);
    expect(texto).toContain(`a."status" IN ('SENT', 'DELIVERED', 'READ')`);
    expect(texto).toContain(`c."aiState" = 'HANDED_OFF'`);
  });

  it('devuelve si la marcó como no leída y si está fijada', async () => {
    const { service, as } = setup({
      conversations: [conv('c1')],
      states: [{ conversationId: 'c1', lastReadAt: READ_AT, markedUnread: true, pinnedAt: new Date() }],
    });
    const [item] = (await as(() => service.list({}))).items;
    expect(item).toMatchObject({ markedUnread: true, pinned: true, unreadCount: 0 });
  });

  it('la vista «No leídas» usa las conversaciones sin leer de esta persona (en la cuenta del contexto)', async () => {
    const { service, as, conversationFindMany, queryRaw } = setup({ unreadIds: ['c7', 'c8'] });
    await as(() => service.list({ view: 'unread' }));
    const sinLeer = queryRaw.mock.calls.filter((c) => JSON.stringify(c).includes('markedUnread'));
    expect(sinLeer).toHaveLength(1);
    const sql = JSON.stringify(sinLeer[0]);
    expect(sql).toContain('acc-1');
    expect(sql).toContain('u1');
    // La misma regla de la IA que el número de la lista.
    expect(sql).toContain(`a.\\"senderType\\" = 'AI'`);
    expect(sql).toContain('HANDED_OFF');
    expect(JSON.stringify((conversationFindMany.mock.calls[0][0] as Record<string, unknown>).where)).toContain('"id":{"in":["c7","c8"]}');
  });

  it('el contador de la vista «No leídas» sale de lo mismo', async () => {
    const { service, as, count } = setup({ unreadIds: ['c7', 'c8', 'c9'] });
    await as(() => service.counts());
    const llamadas = count.mock.calls.map((c) => JSON.stringify((c[0] as Record<string, unknown>).where));
    expect(llamadas.some((w) => w.includes('"id":{"in":["c7","c8","c9"]}'))).toBe(true);
  });
});

describe('Fijar conversaciones (personal)', () => {
  it('en la primera página las fijadas van arriba y no se repiten en el resto', async () => {
    const { service, as, conversationFindMany } = setup({
      conversations: [conv('c2'), conv('c3')],
      pinnedConversations: [conv('c1')],
      states: [{ conversationId: 'c1', lastReadAt: READ_AT, markedUnread: false, pinnedAt: new Date() }],
    });
    const page = await as(() => service.list({}));
    expect(page.items.map((i) => i.id)).toEqual(['c1', 'c2', 'c3']);
    const principal = JSON.stringify((conversationFindMany.mock.calls.at(-1)![0] as Record<string, unknown>).where);
    expect(principal).toContain('"notIn":["c1"]');
  });

  it('al pedir más páginas no se vuelven a traer las fijadas', async () => {
    const { service, as } = setup({
      conversations: [conv('c2')],
      pinnedConversations: [conv('c1')],
      states: [{ conversationId: 'c1', lastReadAt: READ_AT, markedUnread: false, pinnedAt: new Date() }],
    });
    const page = await as(() => service.list({ cursor: 'c2' }));
    expect(page.items.map((i) => i.id)).toEqual(['c2']);
  });

  it('fijar guarda la fecha para esta persona sin borrar lo que tenía sin leer', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setPinned('c1', true));
    const args = upsert.mock.calls[0][0] as Record<string, any>;
    expect(args.where).toEqual({ userId_conversationId: { userId: 'u1', conversationId: 'c1' } });
    expect(args.update.pinnedAt).toBeInstanceOf(Date);
    expect(args.create).toMatchObject({ accountId: 'acc-1', userId: 'u1', conversationId: 'c1', lastReadAt: SINCE });
  });

  it('quitar la fijación deja la fecha vacía', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setPinned('c1', false));
    expect((upsert.mock.calls[0][0] as Record<string, any>).update).toEqual({ pinnedAt: null });
  });

  it(`no deja fijar más de ${MAX_PINNED}`, async () => {
    const { service, as, upsert } = setup({ found: conv('c1'), pinnedCount: MAX_PINNED });
    await expect(as(() => service.setPinned('c1', true))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('Marcar como leído / no leído (personal)', () => {
  it('marcar como leído guarda «leído hasta ahora» solo para esta persona y avisa a sus pantallas', async () => {
    const { service, as, upsert, realtime } = setup({ found: conv('c1') });
    await as(() => service.markRead('c1'));
    const args = upsert.mock.calls[0][0] as Record<string, any>;
    expect(args.where).toEqual({ userId_conversationId: { userId: 'u1', conversationId: 'c1' } });
    expect(args.update).toMatchObject({ markedUnread: false });
    expect(args.update.lastReadAt).toBeInstanceOf(Date);
    expect(realtime.toUser).toHaveBeenCalledWith('u1', 'conversation.updated', expect.objectContaining({ id: 'c1' }));
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });

  it('marcar como no leído pone el punto sin tocar hasta dónde había leído', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.markUnread('c1'));
    const args = upsert.mock.calls[0][0] as Record<string, any>;
    expect(args.update).toEqual({ markedUnread: true });
    expect(args.create).toMatchObject({ markedUnread: true, lastReadAt: SINCE });
  });

  it('una conversación de otra cuenta no se puede marcar', async () => {
    const { service, as, upsert } = setup({ found: null });
    await expect(as(() => service.markUnread('ajena'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.setPinned('ajena', true))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });
});
