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

/** Operadores de filtro que sabe evaluar el doble. Cualquier otro lanza: un filtro mal escrito no debe pasar en silencio. */
const OPERADORES = new Set(['not', 'startsWith', 'gt', 'gte', 'lt', 'lte', 'in', 'notIn']);

/** Evalúa el subconjunto de filtros de Prisma que usan estas consultas. */
function coincide(fila: Fila, where: Fila, db: { conversaciones: Fila[] }): boolean {
  return Object.entries(where).every(([clave, valor]) => {
    if (clave === 'conversation') {
      const chat = db.conversaciones.find((c) => c.id === fila.conversationId);
      return !!chat && coincide(chat, valor, db);
    }
    if (valor !== null && typeof valor === 'object' && !(valor instanceof Date)) {
      const desconocidos = Object.keys(valor).filter((o) => !OPERADORES.has(o));
      if (desconocidos.length) throw new Error(`El doble no conoce el operador de filtro «${desconocidos.join(', ')}» (en ${clave})`);
      const v = fila[clave];
      if ('not' in valor && !(v !== valor.not)) return false;
      if ('startsWith' in valor && !(typeof v === 'string' && v.startsWith(valor.startsWith))) return false;
      if ('gt' in valor && !(v > valor.gt)) return false;
      if ('gte' in valor && !(v >= valor.gte)) return false;
      if ('lt' in valor && !(v < valor.lt)) return false;
      if ('lte' in valor && !(v <= valor.lte)) return false;
      if ('in' in valor && !valor.in.includes(v)) return false;
      if ('notIn' in valor && valor.notIn.includes(v)) return false;
      return true;
    }
    return fila[clave] === valor;
  });
}

const masReciente = (filas: Fila[], campo: string) => [...filas].sort((a, b) => b[campo].getTime() - a[campo].getTime() || String(b.id).localeCompare(String(a.id)))[0] ?? null;
const cede = () => new Promise<void>((r) => setImmediate(r));

/** Como `select` de Prisma: solo devuelve los campos pedidos; un campo que el código no pide llega como `undefined`. */
const proyectar = <T extends Fila | null>(fila: T, select?: Record<string, boolean>): T =>
  (fila && select ? Object.fromEntries(Object.entries(select).filter(([, v]) => v).map(([k]) => [k, fila[k]])) : fila) as T;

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
    consultasDeDifusion: 0,
    transacciones: 0,
  };
  let secuencia = 100;
  const colas = new Map<string, Promise<void>>();

  const conversation = {
    findFirst: vi.fn(async ({ where, orderBy, select }: Fila) => {
      await cede();
      const filas = db.conversaciones.filter((c) => coincide(c, where, db));
      return proyectar(orderBy?.lastMessageAt ? masReciente(filas, 'lastMessageAt') : (filas[0] ?? null), select);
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
    findFirst: vi.fn(async ({ where, orderBy, select }: Fila) => {
      db.consultasDeMensajes++;
      await cede();
      const filas = db.mensajes.filter((m) => coincide(m, where, db));
      return proyectar(orderBy ? masReciente(filas, 'createdAt') : (filas[0] ?? null), select);
    }),
    /** Las difusiones se buscan con `findMany` (varias candidatas) y se cuentan aparte de `findFirst`. */
    findMany: vi.fn(async ({ where, orderBy, take, select }: Fila) => {
      db.consultasDeDifusion++;
      await cede();
      const filas = db.mensajes.filter((m) => coincide(m, where, db)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || String(b.id).localeCompare(String(a.id)));
      return (orderBy ? filas.slice(0, take ?? filas.length) : filas).map((f) => proyectar(f, select));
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
      db.transacciones++;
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
  return { service, db, prisma, realtime, events, message, conversation };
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
  status: 'READ',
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

  it('un chat silencioso con valores viejos en cada campo queda, al reabrirse, como un chat nuevo (y el updateMany los restablece todos)', async () => {
    const viejo = chat('c1', { aiEnabled: false, aiState: 'HANDED_OFF', firstResponseAt: hace(20), hiddenAt: hace(5), slaDueAt: hace(4), awaitingSince: hace(4), unreadCount: 5 });
    const { service, db, conversation } = montar({ conversaciones: [viejo], mensajes: [difusion('m1', 'c1', 3)] });
    await service.ingestInbound(respuesta(), 'p1');
    const nuevo = montar();
    await nuevo.service.ingestInbound(respuesta({ externalMessageId: 'wamid.R2' }), 'p2');
    const comoNuevo = nuevo.db.conversaciones.find((c) => c.personId === 'p2')!;
    const reabierto = db.conversaciones.find((c) => c.id === 'c1')!;
    for (const campo of ['status', 'aiEnabled', 'aiState', 'firstResponseAt', 'hiddenAt', 'slaDueAt', 'awaitingSince', 'unreadCount', 'assigneeId']) expect(reabierto[campo], campo).toEqual(comoNuevo[campo]);
    expect(reabierto).toMatchObject({ status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', firstResponseAt: null, hiddenAt: null, slaDueAt: null, awaitingSince: null, unreadCount: 1 });
    // Lo que escribe el propio ingreso del mensaje (hiddenAt, no leídos) no debe tapar al restablecimiento: se mira el updateMany.
    expect(conversation.updateMany.mock.calls[0]![0].data).toMatchObject({ status: 'BOT', unreadCount: 0, aiEnabled: true, aiState: 'ATTENDING', awaitingSince: null, slaDueAt: null, firstResponseAt: null, hiddenAt: null });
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

describe('Qué difusiones y qué salientes cuentan al reabrir (T04, revisión)', () => {
  const saliente = (id: string, conversationId: string, dias: number, extra: Fila = {}): Fila => ({ id, accountId: 'acc-1', conversationId, direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', clientId: null, payload: null, status: 'SENT', createdAt: hace(dias), ...extra });

  it('difusión 1 entregada y difusión 2 fallida (más reciente) en el mismo chat: se reabre con el broadcastId de la 1', async () => {
    const { service, db, events } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 3), difusion('m2', 'c1', 1, { status: 'FAILED' })] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).toBe('c1');
    expect(db.conversaciones).toHaveLength(1);
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.objectContaining({ broadcastId: 'bc-m1' }));
  });

  it.each(['FAILED', 'PENDING'])('una única difusión %s (que la persona nunca recibió) no reabre nada: la respuesta abre un chat nuevo, sin broadcastId', async (estado) => {
    const { service, db, events } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1, { status: estado })] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).not.toBe('c1');
    expect(db.conversaciones.find((c) => c.id === 'c1')!.status).toBe('RESOLVED');
    expect(events.publish.mock.calls.find((c) => c[1] === 'message.received')![2]).not.toHaveProperty('broadcastId');
  });

  it.each(['SENT', 'DELIVERED', 'READ'])('una difusión %s sí cuenta', async (estado) => {
    const { service } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1, { status: estado })] });
    expect((await service.ingestInbound(respuesta(), 'p1'))?.conversation.id).toBe('c1');
  });

  it.each(['FAILED', 'PENDING'])('un saliente %s del equipo posterior a la difusión no cuenta como «el equipo escribió»: se reabre', async (estado) => {
    const { service } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 3), saliente('m-asesor', 'c1', 2, { status: estado })] });
    expect((await service.ingestInbound(respuesta(), 'p1'))?.conversation.id).toBe('c1');
  });

  it('un saliente enviado del equipo posterior sigue impidiendo reabrir', async () => {
    const { service } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 3), saliente('m-asesor', 'c1', 2)] });
    expect((await service.ingestInbound(respuesta(), 'p1'))?.conversation.id).not.toBe('c1');
  });

  it('un mensaje con prefijo bc: pero sin marca completa no cuenta como difusión ni tapa la difusión real', async () => {
    // El falso es el más reciente de la persona (en otro chat suyo): antes se elegía él y no se reabría nada.
    const { service, events } = montar({
      conversaciones: [chat('c-real'), chat('c-otro')],
      mensajes: [difusion('m1', 'c-real', 3), saliente('m-falso', 'c-otro', 1, { clientId: 'bc:r-falso', payload: null }), saliente('m-falso2', 'c-otro', 0.5, { clientId: 'bc:r-falso2', payload: { broadcast: { name: 'sin id' } } })],
    });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).toBe('c-real');
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.objectContaining({ broadcastId: 'bc-m1' }));
  });

  it('un operador de filtro desconocido hace fallar al doble (un filtro mal escrito no pasa en silencio)', () => {
    expect(() => coincide({ a: 1 }, { a: { contains: 1 } }, { conversaciones: [] })).toThrow(/operador/);
  });
});

describe('Ventana de 7 días (se cuenta desde la creación del mensaje de difusión, medida en la hora del mensaje que responde)', () => {
  it('7 días justos ya abre un chat nuevo; un milisegundo menos reabre', async () => {
    const justo = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 7)] });
    expect((await justo.service.ingestInbound(respuesta(), 'p1'))?.conversation.id).not.toBe('c1');
    const casi = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 7, { createdAt: new Date(hace(7).getTime() + 1) })] });
    expect((await casi.service.ingestInbound(respuesta(), 'p1'))?.conversation.id).toBe('c1');
  });
});

describe('Una difusión posterior al mensaje que responde no cuenta (cota superior: createdAt <= hora del mensaje)', () => {
  it('silencioso: una difusión creada un minuto DESPUÉS de la hora del mensaje no reabre nada; una creada en ese mismo instante sí', async () => {
    const despues = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 0, { createdAt: new Date(AHORA.getTime() + 60_000) })] });
    const r = await despues.service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).not.toBe('c1');
    expect(despues.db.conversaciones.find((c) => c.id === 'c1')!.status).toBe('RESOLVED');
    const justo = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 0, { createdAt: new Date(AHORA) })] });
    expect((await justo.service.ingestInbound(respuesta(), 'p1'))?.conversation.id).toBe('c1');
  });

  it('chat abierto: una difusión posterior a la hora del mensaje no pone broadcastId', async () => {
    const { service, events } = montar({ conversaciones: [chat('c-abierto', { status: 'OPEN', assigneeId: 'u1' })], mensajes: [difusion('m1', 'c-abierto', 0, { createdAt: new Date(AHORA.getTime() + 60_000) })] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(events.publish.mock.calls.find((c) => c[1] === 'message.received')![2]).not.toHaveProperty('broadcastId');
  });
});

describe('Un chat abierto de OTRA cuenta o de OTRO canal con la misma persona no se reutiliza', () => {
  const ajenos = () => [chat('c-ajeno', { accountId: 'acc-2', status: 'OPEN', assigneeId: 'u9', unreadCount: 2 }), chat('c-otro-canal', { channelId: 'ch2', status: 'OPEN', assigneeId: 'u9', unreadCount: 2 })];

  it('ingestInbound crea su propio chat y deja los ajenos intactos', async () => {
    const { service, db, events } = montar({ conversaciones: ajenos() });
    const antes = structuredClone(db.conversaciones);
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.isNew).toBe(true);
    expect(['c-ajeno', 'c-otro-canal']).not.toContain(r?.conversation.id);
    expect(db.conversaciones).toHaveLength(3);
    expect(db.conversaciones.filter((c) => c.id === 'c-ajeno' || c.id === 'c-otro-canal')).toEqual(antes);
    expect(events.publish.mock.calls.map((c) => c[1])).toContain('conversation.created');
  });

  it('ensureQuietConversation tampoco los usa', async () => {
    const { service, db } = montar({ conversaciones: ajenos() });
    const id = await service.ensureQuietConversation('acc-1', 'p1', 'ch1');
    expect(['c-ajeno', 'c-otro-canal']).not.toContain(id);
    expect(db.conversaciones).toHaveLength(3);
  });
});

describe('Respuesta con el chat abierto: broadcastId (contrato message.received)', () => {
  const abierto = (extra: Fila = {}) => chat('c-abierto', { status: 'OPEN', assigneeId: 'u1', ...extra });
  const recibido = (events: { publish: { mock: { calls: unknown[][] } } }) => events.publish.mock.calls.find((c) => c[1] === 'message.received')![2] as Fila;

  it('con una difusión entregada de los últimos 7 días en ese chat, el evento lleva su broadcastId', async () => {
    const { service, events } = montar({ conversaciones: [abierto()], mensajes: [difusion('m1', 'c-abierto', 2)] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.isNew).toBe(false);
    expect(recibido(events)).toMatchObject({ conversationId: 'c-abierto', isNewConversation: false, broadcastId: 'bc-m1' });
    expect(events.publish.mock.calls.map((c) => c[1])).toEqual(['message.received']);
  });

  it('R36: un chat abierto cuyo último mensaje entrante fue ayer y con una difusión entregada de hace 2 días: el evento lleva su broadcastId', async () => {
    const { service, events } = montar({ conversaciones: [abierto({ lastInboundAt: hace(1) })], mensajes: [difusion('m1', 'c-abierto', 2)] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(recibido(events)).toMatchObject({ conversationId: 'c-abierto', isNewConversation: false, broadcastId: 'bc-m1' });
  });

  it('R36: con el chat abierto, un mensaje del equipo posterior a la difusión no la tapa: el evento sigue llevando su broadcastId', async () => {
    const asesor = { id: 'm-asesor', accountId: 'acc-1', conversationId: 'c-abierto', direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', clientId: null, payload: null, status: 'SENT', createdAt: hace(1) };
    const { service, events } = montar({ conversaciones: [abierto({ lastInboundAt: hace(1) })], mensajes: [difusion('m1', 'c-abierto', 2), asesor] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(recibido(events)).toMatchObject({ conversationId: 'c-abierto', broadcastId: 'bc-m1' });
  });

  it('con dos difusiones, la más reciente; con una fallida más reciente, la última entregada', async () => {
    const { service, events } = montar({ conversaciones: [abierto()], mensajes: [difusion('m1', 'c-abierto', 5), difusion('m2', 'c-abierto', 2), difusion('m3', 'c-abierto', 1, { status: 'FAILED' })] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(recibido(events).broadcastId).toBe('bc-m2');
  });

  it.each([
    ['sin difusión', []],
    ['difusión de hace 8 días', [difusion('m1', 'c-abierto', 8)]],
    ['difusión fallida', [difusion('m1', 'c-abierto', 1, { status: 'FAILED' })]],
    ['prefijo bc: sin marca', [{ ...difusion('m1', 'c-abierto', 1), payload: null }]],
    ['difusión de otro chat', [difusion('m1', 'c-otro', 1)]],
  ])('%s: el evento no lleva broadcastId', async (_nombre, mensajes) => {
    const { service, events } = montar({ conversaciones: [abierto(), chat('c-otro', { personId: 'p2' })], mensajes: mensajes as Fila[] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(recibido(events)).not.toHaveProperty('broadcastId');
  });

  it('cuesta una sola consulta acotada por cuenta y chat, y solo cuando el chat ya existía', async () => {
    const { service, db, message } = montar({ conversaciones: [abierto()], mensajes: [difusion('m1', 'c-abierto', 1)] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(message.findMany).toHaveBeenCalledTimes(1);
    expect(message.findMany.mock.calls[0]![0].where).toEqual({
      accountId: 'acc-1',
      direction: 'OUTBOUND',
      status: { in: ['SENT', 'DELIVERED', 'READ'] },
      clientId: { startsWith: 'bc:' },
      createdAt: { gt: hace(7), lte: AHORA },
      conversation: { accountId: 'acc-1', id: 'c-abierto' },
    });
    expect(db.consultasDeMensajes).toBe(0);
    // Chat que se crea con este mensaje: no hay mensajes previos que buscar más allá de la reapertura.
    const nuevo = montar();
    await nuevo.service.ingestInbound(respuesta(), 'p1');
    expect(nuevo.message.findMany).toHaveBeenCalledTimes(1); // solo la búsqueda de un chat reabrible, bajo el candado
  });
});

describe('Candado compartido entre responder y preparar el chat silencioso (T04, revisión)', () => {
  const CLAVE = 'quiet-chat:acc-1:p1:ch1';

  it('sin chat abierto, ingestInbound toma el mismo candado que ensureQuietConversation, en una transacción', async () => {
    const { service, db } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1)] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(db.candados).toEqual([CLAVE]);
    expect(db.transacciones).toBe(1);
  });

  it('con un chat abierto no hay transacción ni candado (el camino de siempre)', async () => {
    const { service, db } = montar({ conversaciones: [chat('c-abierto', { status: 'OPEN' })] });
    await service.ingestInbound(respuesta(), 'p1');
    expect(db.candados).toEqual([]);
    expect(db.transacciones).toBe(0);
  });

  it('responder y preparar el chat a la vez no parten el chat: uno solo, y los dos usan el mismo candado', async () => {
    const { service, db } = montar({ conversaciones: [chat('c1')], mensajes: [difusion('m1', 'c1', 1)] });
    const [, silencioso] = await Promise.all([service.ingestInbound(respuesta(), 'p1'), service.ensureQuietConversation('acc-1', 'p1', 'ch1')]);
    expect(silencioso).toBe('c1');
    expect(db.conversaciones).toHaveLength(1);
    expect(db.candados).toEqual([CLAVE, CLAVE]);
  });

  it('dos mensajes de alguien sin chat a la vez crean un solo chat (la comprobación se repite bajo el candado)', async () => {
    const { service, db, events } = montar();
    const [a, b] = await Promise.all([service.ingestInbound(respuesta(), 'p1'), service.ingestInbound(respuesta({ externalMessageId: 'wamid.R2' }), 'p1')]);
    expect(db.conversaciones).toHaveLength(1);
    expect(a?.conversation.id).toBe(b?.conversation.id);
    expect(events.publish.mock.calls.filter((c) => c[1] === 'conversation.created')).toHaveLength(1);
  });
});

describe('Chats con historia no se reutilizan ni se tocan (T04, revisión)', () => {
  const conHistoria = (extra: Fila = {}) => chat('c-hist', { lastInboundAt: hace(40), lastMessageAt: hace(39), createdAt: hace(60), firstResponseAt: hace(59), referral: { source: 'anuncio' }, ...extra });

  it('un chat resuelto con mensajes entrantes no se reutiliza: se crea uno silencioso nuevo', async () => {
    const { service, db } = montar({ conversaciones: [conHistoria()] });
    const id = await service.ensureQuietConversation('acc-1', 'p1', 'ch1');
    expect(id).not.toBe('c-hist');
    expect(db.conversaciones).toHaveLength(2);
    expect(db.conversaciones.find((c) => c.id === id)).toMatchObject({ status: 'RESOLVED', lastInboundAt: null });
  });

  it('un chat resuelto silencioso (sin entrantes) sí se reutiliza, aunque haya otro con historia más reciente', async () => {
    const { service } = montar({ conversaciones: [chat('c-silencioso', { lastMessageAt: hace(20) }), conHistoria({ lastMessageAt: hace(2) })] });
    expect(await service.ensureQuietConversation('acc-1', 'p1', 'ch1')).toBe('c-silencioso');
  });

  it('difusión + respuesta no cambian el chat con historia: createdAt, firstResponseAt y referral quedan como estaban', async () => {
    const { service, db, events } = montar({ conversaciones: [conHistoria()] });
    const antes = structuredClone(db.conversaciones[0]);
    const silencioso = await service.ensureQuietConversation('acc-1', 'p1', 'ch1');
    db.mensajes.push(difusion('m1', silencioso, 1));
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).toBe(silencioso);
    expect(db.conversaciones.find((c) => c.id === 'c-hist')).toEqual(antes);
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'message.received', expect.objectContaining({ conversationId: silencioso, broadcastId: 'bc-m1' }));
  });

  it('una difusión que quedó en un chat con historia no lo reabre (no se le restablece nada): la respuesta abre uno nuevo', async () => {
    const { service, db } = montar({ conversaciones: [conHistoria()], mensajes: [difusion('m1', 'c-hist', 1)] });
    const r = await service.ingestInbound(respuesta(), 'p1');
    expect(r?.conversation.id).not.toBe('c-hist');
    expect(db.conversaciones.find((c) => c.id === 'c-hist')).toMatchObject({ status: 'RESOLVED', referral: { source: 'anuncio' }, firstResponseAt: hace(59), createdAt: hace(60) });
  });

  it('al reabrir, referral solo se escribe si el mensaje entrante trae uno', async () => {
    const sin = montar({ conversaciones: [chat('c1', { referral: { source: 'previo' } })], mensajes: [difusion('m1', 'c1', 1)] });
    await sin.service.ingestInbound(respuesta(), 'p1');
    expect(sin.db.conversaciones[0]!.referral).toEqual({ source: 'previo' });
    const con = montar({ conversaciones: [chat('c1', { referral: { source: 'previo' } })], mensajes: [difusion('m1', 'c1', 1)] });
    await con.service.ingestInbound(respuesta({ referral: { source: 'nuevo' } as never }), 'p1');
    expect(con.db.conversaciones[0]!.referral).toEqual({ source: 'nuevo' });
  });
});
