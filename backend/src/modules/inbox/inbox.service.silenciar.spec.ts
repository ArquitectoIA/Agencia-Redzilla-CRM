import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * Silenciar y marcar como favorito son personales (como fijar y archivar): cada persona tiene los suyos y nadie más los
 * ve. Un silencio de 8 horas o 1 semana vence solo; «siempre» no vence.
 */
const SINCE = new Date('2026-01-01T00:00:00Z');
const HORA = 3_600_000;

const conv = (id: string) => ({
  id,
  accountId: 'acc-1',
  status: 'OPEN' as const,
  createdAt: new Date('2026-06-01T00:00:00Z'),
  lastInboundAt: null,
  personId: 'p1',
  channelId: 'ch1',
  unreadCount: 0,
  messages: [],
  channel: { type: 'WHATSAPP', status: 'CONNECTED' },
  person: { identifiers: [] },
});

type Estado = { conversationId: string; lastReadAt?: Date; markedUnread?: boolean; pinnedAt?: Date | null; draft?: string | null; favoritedAt?: Date | null; mutedUntil?: Date | null; mutedForever?: boolean; userId?: string };

function setup(f: { found?: Record<string, unknown> | null; states?: Estado[]; role?: 'ADMIN' | 'VIEWER'; unread?: number } = {}) {
  const upsert = vi.fn(async (_args: Record<string, unknown>) => ({}));
  const stateFindMany = vi.fn(async (_args: Record<string, any>) => f.states ?? []);
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => (f.found === undefined ? null : f.found)), count: vi.fn(async () => 0) },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: stateFindMany, upsert },
    membership: { findFirst: vi.fn(async () => ({ createdAt: SINCE })) },
    // El conteo de no leídos de la lista es una consulta directa (sin las que la IA ya contestó).
    $queryRaw: vi.fn(async () => (f.unread ? [{ conversationId: 'c1', n: f.unread }] : [])),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, upsert, stateFindMany, realtime };
}

const datos = (upsert: ReturnType<typeof vi.fn>) => (upsert.mock.calls[0]![0] as Record<string, any>).update as Record<string, unknown>;

describe('Silenciar una conversación (personal)', () => {
  it('8 horas guarda la hora de fin y no marca «siempre»', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    const antes = Date.now();
    await as(() => service.setMuted('c1', '8h'));
    const update = datos(upsert);
    expect(update.mutedForever).toBe(false);
    const fin = (update.mutedUntil as Date).getTime();
    expect(fin).toBeGreaterThanOrEqual(antes + 8 * HORA);
    expect(fin).toBeLessThanOrEqual(Date.now() + 8 * HORA);
  });

  it('1 semana guarda 7 días', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    const antes = Date.now();
    await as(() => service.setMuted('c1', '1w'));
    const fin = (datos(upsert).mutedUntil as Date).getTime();
    expect(fin).toBeGreaterThanOrEqual(antes + 168 * HORA);
    expect(fin).toBeLessThanOrEqual(Date.now() + 168 * HORA);
  });

  it('«siempre» no tiene hora de fin', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setMuted('c1', 'always'));
    expect(datos(upsert)).toEqual({ mutedUntil: null, mutedForever: true });
  });

  it('activar el sonido borra el silencio y no toca nada más', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setMuted('c1', null));
    expect(datos(upsert)).toEqual({ mutedUntil: null, mutedForever: false });
  });

  it('se guarda para esta persona y solo avisa a sus pantallas', async () => {
    const { service, as, upsert, realtime } = setup({ found: conv('c1') });
    await as(() => service.setMuted('c1', 'always'));
    expect((upsert.mock.calls[0]![0] as Record<string, any>).where).toEqual({ userId_conversationId: { userId: 'u1', conversationId: 'c1' } });
    expect(realtime.toUser).toHaveBeenCalledWith('u1', 'conversation.updated', expect.objectContaining({ id: 'c1' }));
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });

  it('una conversación de otra cuenta no se puede silenciar', async () => {
    const { service, as, upsert } = setup({ found: null });
    await expect(as(() => service.setMuted('ajena', '8h'))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('el observador no puede silenciar', async () => {
    const { service, as, upsert } = setup({ found: conv('c1'), role: 'VIEWER' });
    await expect(as(() => service.setMuted('c1', '8h'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('Favoritos (personales)', () => {
  it('marcar guarda la fecha para esta persona', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setFavorite('c1', true));
    expect(datos(upsert).favoritedAt).toBeInstanceOf(Date);
    expect(Object.keys(datos(upsert))).toEqual(['favoritedAt']);
  });

  it('quitar deja la fecha vacía', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setFavorite('c1', false));
    expect(datos(upsert)).toEqual({ favoritedAt: null });
  });

  it('una conversación de otra cuenta no se puede marcar', async () => {
    const { service, as, upsert } = setup({ found: null });
    await expect(as(() => service.setFavorite('ajena', true))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('el observador no puede marcar favoritos', async () => {
    const { service, as, upsert } = setup({ found: conv('c1'), role: 'VIEWER' });
    await expect(as(() => service.setFavorite('c1', true))).rejects.toBeInstanceOf(ForbiddenException);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('Lo que ve la lista y el detalle', () => {
  it('muestra favorito y silenciado ahora, con la hora de fin', async () => {
    const fin = new Date(Date.now() + 2 * HORA);
    const { service, as } = setup({ found: conv('c1'), states: [{ conversationId: 'c1', favoritedAt: new Date(), mutedUntil: fin, mutedForever: false }] });
    const chat = await as(() => service.get('c1'));
    expect(chat).toMatchObject({ favorite: true, muted: true, mutedUntil: fin });
  });

  it('un silencio vencido ya no cuenta, sin que nadie lo limpie', async () => {
    const { service, as } = setup({ found: conv('c1'), states: [{ conversationId: 'c1', mutedUntil: new Date(Date.now() - HORA), mutedForever: false }] });
    const chat = await as(() => service.get('c1'));
    expect(chat).toMatchObject({ favorite: false, muted: false });
  });

  it('«siempre» cuenta como silenciado y no trae hora de fin', async () => {
    const { service, as } = setup({ found: conv('c1'), states: [{ conversationId: 'c1', mutedUntil: null, mutedForever: true }] });
    const chat = await as(() => service.get('c1'));
    expect(chat).toMatchObject({ muted: true, mutedUntil: null });
  });

  it('un chat silenciado conserva su número de no leídos', async () => {
    const { service, as } = setup({ found: conv('c1'), unread: 3, states: [{ conversationId: 'c1', mutedUntil: null, mutedForever: true }] });
    const chat = await as(() => service.get('c1'));
    expect(chat).toMatchObject({ muted: true, unreadCount: 3 });
  });

  it('sin registro: ni favorito ni silenciado', async () => {
    const { service, as } = setup({ found: conv('c1'), states: [] });
    const chat = await as(() => service.get('c1'));
    expect(chat).toMatchObject({ favorite: false, muted: false, mutedUntil: null });
  });
});

describe('Archivar y fijar conservan el silencio y el favorito', () => {
  it('archivar solo cambia archivada y fijada', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setArchived('c1', true));
    expect(Object.keys(datos(upsert)).sort()).toEqual(['archivedAt', 'pinnedAt']);
  });

  it('fijar solo cambia fijada', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setPinned('c1', false));
    expect(Object.keys(datos(upsert))).toEqual(['pinnedAt']);
  });
});

describe('silencedUsers: quién tiene el chat silenciado ahora (lo usan los avisos push)', () => {
  it('devuelve solo a quien lo tiene silenciado por tiempo vigente o siempre', async () => {
    const ahora = Date.now();
    const { service, stateFindMany } = setup({
      states: [
        { conversationId: 'c1', userId: 'a', mutedUntil: new Date(ahora + HORA), mutedForever: false },
        { conversationId: 'c1', userId: 'b', mutedUntil: new Date(ahora - HORA), mutedForever: false },
        { conversationId: 'c1', userId: 'c', mutedUntil: null, mutedForever: true },
        { conversationId: 'c1', userId: 'd', mutedUntil: null, mutedForever: false },
      ],
    });
    const silenciados = await service.silencedUsers('acc-1', 'c1', ['a', 'b', 'c', 'd', 'e']);
    expect([...silenciados].sort()).toEqual(['a', 'c']);
    const where = stateFindMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ accountId: 'acc-1', conversationId: 'c1', userId: { in: ['a', 'b', 'c', 'd', 'e'] } });
  });

  it('sin personas no consulta nada', async () => {
    const { service, stateFindMany } = setup();
    expect((await service.silencedUsers('acc-1', 'c1', [])).size).toBe(0);
    expect(stateFindMany).not.toHaveBeenCalled();
  });
});
