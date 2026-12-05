import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { InboxService } from './inbox.service.js';
import { INBOX_VIEWS } from './inbox.types.js';
import type { InboundMessage } from '../channels/channel-adapter.js';

/**
 * Chat «silencioso» de las difusiones: un chat ya resuelto para alguien que nunca escribió. No aparece en la bandeja,
 * no suma no leídos ni cambia responsable. Si la persona responde dentro de los 7 días siguientes al mensaje de
 * difusión, ese mismo chat se reabre y se trata en todo como uno nuevo.
 */

const DIA = 86_400_000;
const AHORA = new Date('2026-12-05T15:00:00.000Z');
const hace = (dias: number) => new Date(AHORA.getTime() - dias * DIA);

type Fila = Record<string, any>;

/** Evalúa el subconjunto de filtros de Prisma que usan estas consultas. */
function coincide(fila: Fila, where: Fila, db: { conversaciones: Fila[] }): boolean {
  return Object.entries(where).every(([clave, valor]) => {
    if (clave === 'conversation') {
      const chat = db.conversaciones.find((c) => c.id === fila.conversationId);
      return !!chat && coincide(chat, valor, db);
    }
    if (valor !== null && typeof valor === 'object' && !(valor instanceof Date)) {
      const v = fila[clave];
      if ('not' in valor) return v !== valor.not;
      if ('startsWith' in valor) return typeof v === 'string' && v.startsWith(valor.startsWith);
      if ('gt' in valor && !(v > valor.gt)) return false;
      if ('lte' in valor && !(v <= valor.lte)) return false;
      if ('in' in valor) return valor.in.includes(v);
      return true;
    }
    return fila[clave] === valor;
  });
}

const masReciente = (filas: Fila[], campo: string) => [...filas].sort((a, b) => b[campo].getTime() - a[campo].getTime() || String(b.id).localeCompare(String(a.id)))[0] ?? null;
const cede = () => new Promise<void>((r) => setImmediate(r));

/**
 * Base de datos en memoria. `$transaction` imita `pg_advisory_xact_lock`: quien pide el mismo candado espera a que
 * la transacción que lo tiene termine. Cada lectura y escritura cede el turno para que, sin candado, dos llamadas
 * a la vez se pisen.
 */
function montar(inicial: { conversaciones?: Fila[]; mensajes?: Fila[] } = {}) {
  const db = {
    conversaciones: [...(inicial.conversaciones ?? [])],
    mensajes: [...(inicial.mensajes ?? [])],
    candados: [] as string[],
    consultasDeMensajes: 0,
  };
  let secuencia = 100;
  const colas = new Map<string, Promise<void>>();

  const conversation = {
    findFirst: vi.fn(async ({ where, orderBy }: Fila) => {
      await cede();
      const filas = db.conversaciones.filter((c) => coincide(c, where, db));
      return orderBy?.lastMessageAt ? masReciente(filas, 'lastMessageAt') : (filas[0] ?? null);
    }),
    findFirstOrThrow: vi.fn(async ({ where }: Fila) => {
      await cede();
      const fila = db.conversaciones.find((c) => coincide(c, where, db));
      if (!fila) throw new Error('no existe');
      return fila;
    }),
    create: vi.fn(async ({ data }: Fila) => {
      await cede();
      const fila = { id: `c${++secuencia}`, status: 'BOT', unreadCount: 0, assigneeId: null, awaitingSince: null, slaDueAt: null, firstResponseAt: null, aiEnabled: true, aiState: 'ATTENDING', hiddenAt: null, referral: null, lastInboundAt: null, lastMessageAt: new Date(AHORA), createdAt: new Date(AHORA), ...data };
      db.conversaciones.push(fila);
      return fila;
    }),
    update: vi.fn(async ({ where, data }: Fila) => {
      await cede();
      const fila = db.conversaciones.find((c) => c.id === where.id)!;
      for (const [k, v] of Object.entries(data)) fila[k] = v && typeof v === 'object' && 'increment' in (v as Fila) ? fila[k] + (v as Fila).increment : v;
      return fila;
    }),
    updateMany: vi.fn(async ({ where, data }: Fila) => {
      await cede();
      const filas = db.conversaciones.filter((c) => coincide(c, where, db));
      for (const fila of filas) Object.assign(fila, data);
      return { count: filas.length };
    }),
  };
  const message = {
    findUnique: vi.fn(async () => null),
    findFirst: vi.fn(async ({ where, orderBy }: Fila) => {
      db.consultasDeMensajes++;
      await cede();
      const filas = db.mensajes.filter((m) => coincide(m, where, db));
      return orderBy ? masReciente(filas, 'createdAt') : (filas[0] ?? null);
    }),
    create: vi.fn(async ({ data }: Fila) => {
      await cede();
      const fila = { id: `m${++secuencia}`, createdAt: new Date(AHORA), ...data };
      db.mensajes.push(fila);
      return fila;
    }),
  };
  const raiz = {
    conversation,
    message,
    person: {
      findUnique: vi.fn(async () => ({ blockedAt: null })),
      findFirst: vi.fn(async ({ where }: Fila) => (where.accountId === 'acc-1' && where.id.startsWith('p') ? { id: where.id } : null)),
    },
    channelConnection: { findFirst: vi.fn(async ({ where }: Fila) => (where.accountId === 'acc-1' ? { id: where.id } : null)) },
  };
  const prisma = {
    ...raiz,
    $transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
      const tomados: (() => void)[] = [];
      const tx = {
        ...raiz,
        $executeRaw: async (_texto: TemplateStringsArray, clave: string) => {
          db.candados.push(clave);
          const anterior = colas.get(clave) ?? Promise.resolve();
          let liberar!: () => void;
          colas.set(clave, new Promise<void>((r) => (liberar = r)));
          tomados.push(liberar);
          await anterior;
        },
      };
      try {
        return await cb(tx);
      } finally {
        tomados.forEach((l) => l());
      }
    },
    $queryRaw: vi.fn(async () => []),
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const events = { publish: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, events as never, { touch: vi.fn() } as never, {} as never, {} as never, { emit: vi.fn() } as never);
  return { service, db, prisma, realtime, events, message };
}

const chat = (id: string, extra: Fila = {}): Fila => ({
  id,
  accountId: 'acc-1',
  personId: 'p1',
  channelId: 'ch1',
  status: 'RESOLVED',
  unreadCount: 0,
  assigneeId: null,
  awaitingSince: null,
  slaDueAt: null,
  firstResponseAt: null,
  aiEnabled: true,
  aiState: 'ATTENDING',
  hiddenAt: null,
  referral: null,
  lastInboundAt: null,
  createdAt: hace(30),
  lastMessageAt: hace(30),
  ...extra,
});

const difusion = (id: string, conversationId: string, dias: number, extra: Fila = {}): Fila => ({
  id,
  accountId: 'acc-1',
  conversationId,
  direction: 'OUTBOUND',
  senderType: 'SYSTEM',
  type: 'TEMPLATE',
  clientId: `bc:r-${id}`,
  payload: { broadcast: { id: `bc-${id}`, name: 'Promo', recipientId: `r-${id}` } },
  createdAt: hace(dias),
  ...extra,
});

const respuesta = (extra: Partial<InboundMessage> = {}): InboundMessage => ({
  accountId: 'acc-1',
  channelId: 'ch1',
  externalMessageId: 'wamid.R1',
  from: { identifiers: [{ type: 'PHONE', value: '57300' }] },
  type: 'TEXT',
  body: 'Me interesa',
  timestamp: AHORA.toISOString(),
  ...extra,
});

describe('Chat silencioso: la bandeja no lo muestra', () => {
  const scope = { accountId: 'acc-1', userId: 'u1', role: 'ADMIN' as const, isPlatformAdmin: false };

  it('un chat resuelto no entra en ninguna vista de la bandeja', () => {
    const { service } = montar();
    for (const vista of INBOX_VIEWS) {
      const donde = (service as any).viewWhere(vista, scope, 24) as { status?: unknown };
      const estado = donde.status;
      // Cada vista pide un estado concreto (OPEN o BOT) o «no resuelto»: RESOLVED no cumple ninguna.
      const deja = typeof estado === 'string' ? estado === 'RESOLVED' : (estado as { not?: string } | undefined)?.not !== 'RESOLVED';
      expect(deja, `la vista «${vista}» deja pasar los chats resueltos`).toBe(false);
    }
  });

  it('el conteo de no leídos tampoco lo cuenta (la consulta excluye los resueltos)', async () => {
    const { service, prisma } = montar();
    await (service as any).unreadIds(scope);
    const textos = ((prisma.$queryRaw.mock.calls[0] as unknown as [{ strings: string[] }])[0]).strings.join('?');
    expect(textos).toContain(`c."status" <> 'RESOLVED'`);
  });
});

describe('inbox.ensureQuietConversation', () => {
  it('crea un chat resuelto, sin no leídos ni responsable, y no avisa a nadie', async () => {
    const { service, db, events, realtime } = montar();
    const id = await service.ensureQuietConversation('acc-1', 'p1', 'ch1');
    expect(db.conversaciones).toHaveLength(1);
    expect(db.conversaciones[0]).toMatchObject({ id, accountId: 'acc-1', personId: 'p1', channelId: 'ch1', status: 'RESOLVED', unreadCount: 0, assigneeId: null });
    expect(events.publish).not.toHaveBeenCalled();
    expect(realtime.toAccount).not.toHaveBeenCalled();
    // El chat creado no entra en ninguna vista: su estado es RESOLVED.
    expect(db.conversaciones[0]!.status).toBe('RESOLVED');
  });

  it('dos llamadas a la vez devuelven el mismo chat y solo crean uno, bajo un candado de la base por cuenta, persona y canal', async () => {
    const { service, db } = montar();
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => service.ensureQuietConversation('acc-1', 'p1', 'ch1')));
    expect(new Set([a, b, c]).size).toBe(1);
    expect(db.conversaciones).toHaveLength(1);
    expect(db.candados).toHaveLength(3);
    expect(new Set(db.candados)).toEqual(new Set(['quiet-chat:acc-1:p1:ch1']));
  });

  it('personas distintas no se esperan entre sí: cada una tiene su candado y su chat', async () => {
    const { service, db } = montar();
    const [a, b] = await Promise.all([service.ensureQuietConversation('acc-1', 'p1', 'ch1'), service.ensureQuietConversation('acc-1', 'p2', 'ch1')]);
    expect(a).not.toBe(b);
    expect(new Set(db.candados).size).toBe(2);
  });

  it('quien ya tenía un chat resuelto lo reutiliza, sin tocarlo', async () => {
    const previo = chat('c-viejo', { assigneeId: 'u9', unreadCount: 0, lastMessageAt: hace(10) });
    const { service, db } = montar({ conversaciones: [previo] });
    expect(await service.ensureQuietConversation('acc-1', 'p1', 'ch1')).toBe('c-viejo');
    expect(db.conversaciones).toHaveLength(1);
    expect(db.conversaciones[0]).toMatchObject({ status: 'RESOLVED', assigneeId: 'u9', unreadCount: 0 });
  });

  it('prefiere el chat sin resolver; si no hay, el más reciente aunque esté resuelto', async () => {
    const abierto = montar({ conversaciones: [chat('c-res', { lastMessageAt: hace(1) }), chat('c-abierto', { status: 'OPEN', unreadCount: 3, assigneeId: 'u1', lastMessageAt: hace(9) })] });
    expect(await abierto.service.ensureQuietConversation('acc-1', 'p1', 'ch1')).toBe('c-abierto');
    expect(abierto.db.conversaciones.find((c) => c.id === 'c-abierto')).toMatchObject({ status: 'OPEN', unreadCount: 3, assigneeId: 'u1' });

    const resueltos = montar({ conversaciones: [chat('c-a', { lastMessageAt: hace(20) }), chat('c-b', { lastMessageAt: hace(2) })] });
    expect(await resueltos.service.ensureQuietConversation('acc-1', 'p1', 'ch1')).toBe('c-b');
  });

  it('no mezcla otro canal ni otra cuenta: crea el suyo', async () => {
    const { service, db } = montar({ conversaciones: [chat('c-otro-canal', { channelId: 'ch2' }), chat('c-otra-cuenta', { accountId: 'acc-2' })] });
    const id = await service.ensureQuietConversation('acc-1', 'p1', 'ch1');
    expect(['c-otro-canal', 'c-otra-cuenta']).not.toContain(id);
    expect(db.conversaciones).toHaveLength(3);
  });

  it('una persona o un canal de otra cuenta responde «no existe» y no crea nada', async () => {
    const { service, db } = montar();
    await expect(service.ensureQuietConversation('acc-2', 'p1', 'ch1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.ensureQuietConversation('acc-1', 'x-ajena', 'ch1')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.conversaciones).toHaveLength(0);
  });
});

describe('Responder a una difusión reabre el chat silencioso', () => {
  it('dentro de 7 días reabre ese mismo chat y el evento lleva broadcastId', async () => {
    const { service, db, events } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 3)] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(db.conversaciones).toHaveLength(1);
    expect(r?.conversation.id).toBe('c1');
    expect(r?.isNew).toBe(true);
    expect(db.conversaciones[0]!.status).not.toBe('RESOLVED');
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.objectContaining({ conversationId: 'c1', broadcastId: 'bc-m1', isNewConversation: true }));
  });

  it('queda con el mismo estado y responsable que uno nuevo, y publica conversation.created', async () => {
    // Las dos personas tenían ya un chat con la misma asesora en otro canal; una recibió una difusión, la otra no.
    const previoDe = (persona: string) => chat(`previo-${persona}`, { personId: persona, channelId: 'ch9', assigneeId: 'u7', lastMessageAt: hace(40) });
    const reabierto = montar({ conversaciones: [previoDe('p1'), chat('c1', { assigneeId: null, unreadCount: 0 })], mensajes: [difusion('m1', 'c1', 2)] });
    const nuevo = montar({ conversaciones: [previoDe('p2')] });
    await reabierto.service.ingestInbound(respuesta(), 'p1');
    await nuevo.service.ingestInbound(respuesta({ externalMessageId: 'wamid.R2' }), 'p2');

    const campos = ['status', 'assigneeId', 'unreadCount', 'awaitingSince', 'slaDueAt', 'firstResponseAt', 'aiEnabled', 'aiState', 'hiddenAt', 'lastInboundAt'];
    const a = reabierto.db.conversaciones.find((c) => c.id === 'c1')!;
    const b = nuevo.db.conversaciones.find((c) => c.personId === 'p2' && c.channelId === 'ch1')!;
    for (const campo of campos) expect(a[campo], campo).toEqual(b[campo]);
    expect(a.assigneeId).toBe('u7');
    expect(a.status).toBe('BOT');
    expect(a.unreadCount).toBe(1);
    expect(a.createdAt).toEqual(AHORA);

    const creados = (r: typeof reabierto) => r.events.publish.mock.calls.filter((c) => c[1] === 'conversation.created').map((c) => c[2]);
    expect(creados(reabierto)).toEqual([expect.objectContaining({ conversationId: 'c1', personId: 'p1', channelId: 'ch1', isNewContact: false })]);
    expect(Object.keys(creados(reabierto)[0]).sort()).toEqual(Object.keys(creados(nuevo)[0]).sort());
  });

  it('el chat reabierto muestra el mensaje de difusión antes de la respuesta', async () => {
    const { service, db } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1)] });
    await service.ingestInbound(respuesta(), 'p1');
    const orden = db.mensajes.filter((m) => m.conversationId === 'c1').sort((x, y) => x.createdAt - y.createdAt);
    expect(orden.map((m) => m.id === 'm1' ? 'difusion' : m.direction)).toEqual(['difusion', 'INBOUND']);
    expect(orden[0]!.payload.broadcast.id).toBe('bc-m1');
  });

  it('a los 8 días abre un chat nuevo: el silencioso no se toca y no hay broadcastId', async () => {
    const { service, db, events } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 8)] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(db.conversaciones).toHaveLength(2);
    expect(r?.conversation.id).not.toBe('c1');
    expect(db.conversaciones.find((c) => c.id === 'c1')!.status).toBe('RESOLVED');
    const recibido = events.publish.mock.calls.find((c) => c[1] === 'message.received')![2];
    expect(recibido).not.toHaveProperty('broadcastId');
  });

  it('con dos difusiones en 7 días se reabre el chat de la última (R21)', async () => {
    const { service, db, events } = montar({
      conversaciones: [chat('c-a', { lastMessageAt: hace(1) }), chat('c-b', { lastMessageAt: hace(30) })],
      // La más reciente salió por el chat que la bandeja ve como más viejo: gana el mensaje, no el orden de la lista.
      mensajes: [difusion('m1', 'c-a', 5), difusion('m2', 'c-b', 2)],
    });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).toBe('c-b');
    expect(db.conversaciones.find((c) => c.id === 'c-a')!.status).toBe('RESOLVED');
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.objectContaining({ broadcastId: 'bc-m2' }));
  });

  it('si después de la difusión alguien del equipo escribió en ese chat, abre uno nuevo', async () => {
    const { service, db } = montar({
      conversaciones: [chat('c1')],
      mensajes: [difusion('m1', 'c1', 3), { id: 'm-asesor', accountId: 'acc-1', conversationId: 'c1', direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', clientId: null, payload: null, createdAt: hace(2) }],
    });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).not.toBe('c1');
    expect(db.conversaciones).toHaveLength(2);
  });

  it('una nota interna posterior no cuenta como respuesta del equipo', async () => {
    const { service } = montar({
      conversaciones: [chat('c1')],
      mensajes: [difusion('m1', 'c1', 3), { id: 'm-nota', accountId: 'acc-1', conversationId: 'c1', direction: 'OUTBOUND', senderType: 'USER', type: 'NOTE', clientId: null, payload: null, createdAt: hace(2) }],
    });
    expect((await service.ingestInbound(respuesta(), 'p1'))?.conversation.id).toBe('c1');
  });

  it('una difusión de otra persona, otro canal u otra cuenta no reabre este chat', async () => {
    const { service, db } = montar({
      conversaciones: [chat('c-otra-persona', { personId: 'p2' }), chat('c-otro-canal', { channelId: 'ch2' }), chat('c-otra-cuenta', { accountId: 'acc-2' })],
      mensajes: [difusion('m1', 'c-otra-persona', 1), difusion('m2', 'c-otro-canal', 1), difusion('m3', 'c-otra-cuenta', 1, { accountId: 'acc-2' })],
    });
    await service.ingestInbound(respuesta(), 'p1');
    expect(db.conversaciones).toHaveLength(4);
    expect(db.conversaciones.filter((c) => c.status === 'RESOLVED')).toHaveLength(3);
  });

  it('con un chat abierto el mensaje sigue el camino de siempre: no busca difusiones ni publica conversation.created', async () => {
    const { service, db, events, message } = montar({ conversaciones: [chat('c-abierto', { status: 'OPEN', assigneeId: 'u1' }), chat('c-silencioso')], mensajes: [difusion('m1', 'c-silencioso', 1)] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).toBe('c-abierto');
    expect(r?.isNew).toBe(false);
    expect(db.consultasDeMensajes).toBe(0);
    expect(message.findFirst).not.toHaveBeenCalled();
    expect(db.conversaciones.find((c) => c.id === 'c-silencioso')!.status).toBe('RESOLVED');
    expect(events.publish.mock.calls.map((c) => c[1])).toEqual(['message.received']);
    expect(events.publish.mock.calls[0]![2]).not.toHaveProperty('broadcastId');
  });

  it('dos respuestas a la vez reabren el chat una sola vez', async () => {
    const { service, events } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1)] });
    await Promise.all([service.ingestInbound(respuesta(), 'p1'), service.ingestInbound(respuesta({ externalMessageId: 'wamid.R2' }), 'p1')]);
    expect(events.publish.mock.calls.filter((c) => c[1] === 'conversation.created')).toHaveLength(1);
  });
});
