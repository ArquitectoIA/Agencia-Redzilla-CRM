import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';
import { sendState } from './send-state.js';

/**
 * Bloquear a un contacto: en el CRM siempre queda hecho (no se le escribe, su chat no suena, el bot no responde y sale
 * de la bandeja normal) y además se intenta en el canal de origen, dejando un aviso en el chat si la plataforma no deja.
 */
const conversacion = (id: string, channelId: string, type = 'WHATSAPP') => ({
  id,
  accountId: 'acc-1',
  personId: 'p1',
  channelId,
  channel: { id: channelId, type, name: channelId },
  person: { identifiers: [{ type: 'PHONE', value: '573001112233', retiredAt: null }] },
});

function setup(f: { role?: 'ADMIN' | 'VIEWER'; found?: unknown; conversations?: unknown[]; bloqueo?: { ok: boolean; reason?: string } } = {}) {
  const personUpdate = vi.fn(async (_args: Record<string, any>) => ({}));
  const noteCreate = vi.fn(async (args: Record<string, any>) => ({ id: 'n', ...args.data }));
  const blockInChannel = vi.fn(async (..._args: unknown[]) => f.bloqueo ?? { ok: true });
  const prisma = {
    person: { update: personUpdate },
    conversation: {
      findFirst: vi.fn(async (_args?: unknown) => (f.found === undefined ? { personId: 'p1' } : f.found)),
      findMany: vi.fn(async () => f.conversations ?? [conversacion('c1', 'ch1')]),
      count: vi.fn(async (_args: Record<string, unknown>) => 0),
    },
    message: { create: noteCreate },
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    $queryRaw: vi.fn(async () => []),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }), blockInChannel };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never, {} as never, {} as never);
  vi.spyOn(service, 'emitConversation').mockResolvedValue(undefined as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, personUpdate, noteCreate, blockInChannel, prisma };
}

describe('Bloquear contacto', () => {
  it('queda bloqueada la persona (no solo el chat) con la fecha y quién lo hizo', async () => {
    const { service, as, personUpdate } = setup();
    await as(() => service.setBlocked('c1', true));
    const args = personUpdate.mock.calls[0][0];
    expect(args.where).toEqual({ id: 'p1' });
    expect(args.data.blockedAt).toBeInstanceOf(Date);
    expect(args.data.blockedById).toBe('u1');
  });

  it('desbloquear limpia la fecha y quién lo hizo', async () => {
    const { service, as, personUpdate } = setup();
    await as(() => service.setBlocked('c1', false));
    expect(personUpdate.mock.calls[0][0].data).toEqual({ blockedAt: null, blockedById: null });
  });

  it('intenta bloquear en el canal con el número de la persona y lo dice en el chat', async () => {
    const { service, as, blockInChannel, noteCreate } = setup();
    const r = await as(() => service.setBlocked('c1', true));
    expect(blockInChannel).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch1' }), '573001112233', true);
    expect(noteCreate.mock.calls[0][0].data.body).toBe('Contacto bloqueado en el CRM y en WhatsApp.');
    expect(noteCreate.mock.calls[0][0].data.type).toBe('NOTE');
    expect(r).toEqual({ blocked: true, channels: [{ channel: 'WhatsApp', ok: true, reason: undefined }] });
  });

  it('si la plataforma no deja, igual queda bloqueada en el CRM y el chat avisa por qué', async () => {
    const { service, as, personUpdate, noteCreate } = setup({ bloqueo: { ok: false, reason: 'no escribió en las últimas 24 h' } });
    const r = await as(() => service.setBlocked('c1', true));
    expect(personUpdate).toHaveBeenCalled();
    const texto = noteCreate.mock.calls[0][0].data.body as string;
    expect(texto).toContain('Contacto bloqueado en el CRM.');
    expect(texto).toContain('No se pudo bloquearlo en WhatsApp: no escribió en las últimas 24 h');
    expect(texto).toContain('Hazlo directamente en WhatsApp');
    expect(r.channels[0]).toMatchObject({ channel: 'WhatsApp', ok: false });
  });

  it('con varias conversaciones en el mismo canal intenta una sola vez y avisa en cada una', async () => {
    const { service, as, blockInChannel, noteCreate } = setup({ conversations: [conversacion('c1', 'ch1'), conversacion('c2', 'ch1')] });
    await as(() => service.setBlocked('c1', true));
    expect(blockInChannel).toHaveBeenCalledTimes(1);
    expect(noteCreate).toHaveBeenCalledTimes(2);
  });

  it('con canales distintos intenta en cada uno', async () => {
    const { service, as, blockInChannel } = setup({ conversations: [conversacion('c1', 'ch1'), conversacion('c2', 'ch2', 'MESSENGER')] });
    const r = await as(() => service.setBlocked('c1', true));
    expect(blockInChannel).toHaveBeenCalledTimes(2);
    expect(r.channels.map((c) => c.channel)).toEqual(['WhatsApp', 'Messenger']);
  });

  it('quien solo puede mirar no bloquea', async () => {
    const { service, as, personUpdate } = setup({ role: 'VIEWER' });
    await expect(as(() => service.setBlocked('c1', true))).rejects.toBeInstanceOf(ForbiddenException);
    expect(personUpdate).not.toHaveBeenCalled();
  });

  it('una conversación de otra cuenta no se puede bloquear', async () => {
    const { service, as, personUpdate } = setup({ found: null });
    await expect(as(() => service.setBlocked('ajena', true))).rejects.toBeInstanceOf(NotFoundException);
    expect(personUpdate).not.toHaveBeenCalled();
  });
});

describe('Bloqueados fuera de la bandeja normal', () => {
  it('la lista normal deja fuera a los bloqueados', async () => {
    const { service, as, prisma } = setup();
    const findMany = vi.fn(async (_args: Record<string, any>) => []);
    (prisma.conversation as Record<string, unknown>).findMany = findMany;
    (prisma as Record<string, unknown>).conversationUserState = { findMany: vi.fn(async () => []) };
    (prisma as Record<string, unknown>).membership = { findFirst: vi.fn(async () => ({ createdAt: new Date() })) };
    await as(() => service.list({ view: 'all' }));
    expect(JSON.stringify(findMany.mock.calls[0][0].where)).toContain('"person":{"blockedAt":null}');
  });

  it('la vista «Bloqueados» solo trae a los bloqueados', async () => {
    const { service, as, prisma } = setup();
    const findMany = vi.fn(async (_args: Record<string, any>) => []);
    (prisma.conversation as Record<string, unknown>).findMany = findMany;
    (prisma as Record<string, unknown>).conversationUserState = { findMany: vi.fn(async () => []) };
    (prisma as Record<string, unknown>).membership = { findFirst: vi.fn(async () => ({ createdAt: new Date() })) };
    await as(() => service.list({ view: 'all', blocked: true }));
    const donde = JSON.stringify(findMany.mock.calls[0][0].where);
    expect(donde).toContain('"person":{"blockedAt":{"not":null}}');
    expect(donde).not.toContain('"blockedAt":null');
  });

  it('los contadores de las vistas no cuentan a los bloqueados y dicen cuántos hay', async () => {
    const { service, as, prisma } = setup();
    const count = prisma.conversation.count;
    count.mockImplementation(async (args) => (JSON.stringify(args).includes('"blockedAt":{"not":null}') ? 4 : 0));
    (prisma as Record<string, unknown>).membership = { findFirst: vi.fn(async () => ({ createdAt: new Date() })) };
    const r = await as(() => service.counts());
    expect(r.blocked).toBe(4);
    const vistas = count.mock.calls.filter(([args]) => !JSON.stringify(args).includes('"blockedAt":{"not":null}'));
    expect(vistas.length).toBeGreaterThan(0);
    for (const [args] of vistas) expect(JSON.stringify(args)).toContain('"blockedAt":null');
  });
});

describe('A un bloqueado no se le escribe', () => {
  it('el estado de envío lo impide con un motivo claro, antes que cualquier otro', () => {
    const e = sendState({ identifiers: [], accepted: ['PHONE'], channelStatus: 'DISCONNECTED', windowOpen: false, blocked: true });
    expect(e).toEqual({ canSend: false, reason: 'BLOCKED' });
  });

  it('sin bloqueo todo sigue igual', () => {
    const e = sendState({ identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null }], accepted: ['PHONE'], channelStatus: 'CONNECTED', windowOpen: true });
    expect(e).toEqual({ canSend: true, reason: null });
  });
});

describe('Mensajes que llegan de un bloqueado', () => {
  function ingerir(bloqueado: boolean) {
    const update = vi.fn(async (args: Record<string, any>) => ({ id: 'c1', ...args.data }));
    const prisma = {
      person: { findUnique: vi.fn(async () => ({ blockedAt: bloqueado ? new Date() : null })) },
      message: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []), create: vi.fn(async () => ({ id: 'm1', type: 'TEXT' })) },
      conversation: {
        findFirst: vi.fn(async () => ({ id: 'c1', status: 'OPEN', assigneeId: 'u2', awaitingSince: null, referral: null })),
        update,
      },
    };
    const publish = vi.fn();
    const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
    const service = new InboxService(prisma as never, realtime as never, { publish } as never, { touch: vi.fn() } as never, {} as never, {} as never);
    return { service, update, publish };
  }
  const msg = { accountId: 'acc-1', channelId: 'ch1', type: 'TEXT' as const, body: 'Hola', timestamp: '2026-12-03T10:00:00Z', from: { identifiers: [] } };

  it('el mensaje se guarda pero no suma sin leer, no espera respuesta y no dispara bot ni avisos', async () => {
    const { service, update, publish } = ingerir(true);
    const r = await service.ingestInbound(msg, 'p1');
    expect(r?.message.id).toBe('m1');
    const data = update.mock.calls[0][0].data;
    expect(data.unreadCount).toBeUndefined();
    expect(data.awaitingSince).toBeNull();
    expect(publish).not.toHaveBeenCalled();
  });

  it('de alguien que no está bloqueado todo sigue igual', async () => {
    const { service, update, publish } = ingerir(false);
    await service.ingestInbound(msg, 'p1');
    const data = update.mock.calls[0][0].data;
    expect(data.unreadCount).toEqual({ increment: 1 });
    expect(data.awaitingSince).toBeInstanceOf(Date);
    expect(publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.anything());
  });
});
