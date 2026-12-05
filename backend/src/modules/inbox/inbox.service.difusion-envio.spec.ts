import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';
import { broadcastMark } from './inbox.types.js';
import { ChannelSendError } from '../channels/channel-adapter.js';

/**
 * T05 — `inbox.sendTemplateForBroadcast` y `inbox.uploadBroadcastMedia`.
 * El doble de la base impone la restricción única (cuenta, conversación, clientId) de `Message` como lo hace PostgreSQL
 * (error P2002) y serializa quien pide el mismo candado; cada lectura y escritura cede el turno para que dos llamadas se crucen.
 * La prueba contra la base de verdad está en `test/inbox-broadcast-send.e2e-spec.ts`.
 */
type Fila = Record<string, any>;
const cede = () => new Promise<void>((r) => setImmediate(r));
const CLAVE = 'quiet-chat:acc-1:p1:ch1';

/** Como `select` de Prisma: solo devuelve los campos pedidos (un campo que el código no pide llega como `undefined`). */
const proyectar = <T extends Fila | null>(fila: T, select?: Record<string, boolean>): T =>
  (fila && select ? Object.fromEntries(Object.entries(select).filter(([, v]) => v).map(([k]) => [k, fila[k]])) : fila) as T;

/** Filtro simple de Prisma: igualdad y `{ not }`. Cualquier otro operador lanza, para que un filtro mal escrito no pase en silencio. */
const cumple = (fila: Fila, where: Fila) =>
  Object.entries(where).every(([k, v]) => {
    if (v !== null && typeof v === 'object') {
      const raros = Object.keys(v).filter((o) => o !== 'not');
      if (raros.length) throw new Error(`El doble no conoce el operador «${raros.join(', ')}» (en ${k})`);
      return fila[k] !== v.not;
    }
    return fila[k] === v;
  });

const chatBase = (extra: Fila = {}): Fila => ({
  id: 'c1', accountId: 'acc-1', personId: 'p1', channelId: 'ch1', status: 'RESOLVED', unreadCount: 0, assigneeId: null, awaitingSince: null,
  lastMessageAt: new Date('2026-11-01T10:00:00Z'), lastMessagePreview: 'viejo', ...extra,
});

function montar(opciones: { chats?: Fila[]; prepare?: (...args: any[]) => unknown; send?: ReturnType<typeof vi.fn>; archivos?: Fila[] } = {}) {
  const db = { chats: opciones.chats ?? [chatBase()], mensajes: [] as Fila[], adjuntos: [] as Fila[], candados: [] as string[] };
  let n = 0;
  const colas = new Map<string, Promise<void>>();
  const send = opciones.send ?? vi.fn(async () => ({ externalId: `wamid.${++n}` }));
  const chatDe = (where: Fila) => db.chats.find((c) => (where.id === undefined || c.id === where.id) && (where.accountId === undefined || c.accountId === where.accountId));

  const message = {
    findFirst: vi.fn(async ({ where, select }: Fila) => {
      await cede();
      return proyectar(
        db.mensajes.find((m) => {
          if (m.accountId !== where.accountId || m.clientId !== where.clientId) return false;
          if (where.conversationId !== undefined) return m.conversationId === where.conversationId;
          // Búsqueda por persona: la conversación del mensaje debe cumplir el filtro (cuenta, persona y canal).
          const chat = db.chats.find((c) => c.id === m.conversationId);
          const f = where.conversation ?? {};
          return Boolean(chat) && Object.entries(f).every(([k, v]) => chat![k] === v);
        }) ?? null,
        select,
      );
    }),
    create: vi.fn(async ({ data }: Fila) => {
      await cede();
      if (data.clientId && db.mensajes.some((m) => m.accountId === data.accountId && m.conversationId === data.conversationId && m.clientId === data.clientId)) {
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      }
      const { attachment, ...resto } = data;
      const fila = { id: `m${db.mensajes.length + 1}`, externalId: null, error: null, errorCode: null, createdAt: new Date(), ...resto };
      db.mensajes.push(fila);
      if (attachment) db.adjuntos.push({ messageId: fila.id, ...attachment.create });
      return { ...fila, ...(attachment ? { attachment: attachment.create } : {}) };
    }),
    update: vi.fn(async ({ where, data }: Fila) => {
      await cede();
      const fila = db.mensajes.find((m) => m.id === where.id)!;
      Object.assign(fila, data);
      return { ...fila };
    }),
  };
  const conversation = {
    findFirst: vi.fn(async ({ where, select }: Fila) => {
      await cede();
      return proyectar(chatDe(where) ?? null, select);
    }),
    findFirstOrThrow: vi.fn(async ({ where }: Fila) => {
      await cede();
      const chat = chatDe(where);
      if (!chat) throw new Error('no existe');
      return { ...chat, channel: { id: chat.channelId, type: 'WHATSAPP' }, person: { id: chat.personId, blockedAt: null, identifiers: [{ type: 'PHONE', value: '573001112233', retiredAt: null, createdAt: new Date('2026-01-01') }] } };
    }),
    update: vi.fn(async ({ where, data }: Fila) => {
      await cede();
      Object.assign(chatDe(where)!, data);
      return chatDe(where);
    }),
  };
  const raiz = { message, conversation };
  const prisma = {
    ...raiz,
    messageAttachment: {
      // Aplica el `where` completo: un archivo que no cumple cualquiera de sus condiciones «no existe».
      findFirst: vi.fn(async ({ where }: Fila) => (opciones.archivos ?? []).find((a) => cumple(a, where)) ?? null),
      update: vi.fn(async () => ({})),
    },
    user: { findMany: vi.fn(async () => []) },
    $transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
      const liberar: (() => void)[] = [];
      const tx = {
        ...raiz,
        $executeRaw: async (_t: TemplateStringsArray, clave: string) => {
          db.candados.push(clave);
          const anterior = colas.get(clave) ?? Promise.resolve();
          let suelta!: () => void;
          colas.set(clave, new Promise<void>((r) => (suelta = r)));
          liberar.push(suelta);
          await anterior;
        },
      };
      try {
        return await cb(tx);
      } finally {
        liberar.forEach((l) => l());
      }
    },
  };
  const prepare = vi.fn(
    opciones.prepare ??
      (async (_a: string, _c: string, _ref: unknown, valuesFor: (s: unknown) => Record<string, string>, _u: unknown, uploaded?: Fila) => {
        const values = valuesFor({ slots: [] });
        return { ok: true, name: 'promo', language: 'es', body: `Hola ${values['body.nombre'] ?? ''}`.trim(), buttons: ['Me interesa'], components: [{ type: 'body', values }, ...(uploaded ? [{ type: 'header', id: uploaded.providerMediaId }] : [])], media: uploaded };
      }),
  );
  const channels = {
    adapter: () => ({ recipientIdentifier: ['PHONE'] }),
    send,
    uploadMedia: vi.fn(async () => 'MEDIA-UNA-VEZ'),
    findById: vi.fn(async (accountId: string, id: string) => (accountId === 'acc-1' && id === 'ch1' ? { id, type: 'WHATSAPP' } : null)),
  };
  const storage = { read: vi.fn(async () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])) };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const events = { publish: vi.fn() };
  const emitter = { emit: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, events as never, channels as never, { prepare } as never, storage as never, emitter as never);
  return { service, db, send, prepare, channels, storage, realtime, events, emitter, conversation, message, prisma };
}

const pedido = (extra: Fila = {}) => ({ conversationId: 'c1', template: { name: 'promo', language: 'es' }, values: { 'body.nombre': 'Ana' }, broadcast: { id: 'b1', name: 'Promo de diciembre' }, clientId: 'bc:r1', ...extra });

describe('inbox.sendTemplateForBroadcast: idempotencia', () => {
  it('dos llamadas seguidas con la misma llave envían una vez y devuelven el mismo mensaje', async () => {
    const { service, send, db, prepare } = montar();
    const a = await service.sendTemplateForBroadcast('acc-1', pedido());
    const b = await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(send).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledTimes(1); // la repetida se resuelve por la llave, sin volver a preparar
    expect(a).toMatchObject({ status: 'SENT' });
    expect(b).toEqual(a);
    expect(db.mensajes).toHaveLength(1);
  });

  it('dos llamadas a la vez con la misma llave envían una vez y devuelven el mismo mensaje; la que pierde la carrera no envía', async () => {
    const { service, send, db } = montar();
    const [a, b] = await Promise.all([service.sendTemplateForBroadcast('acc-1', pedido()), service.sendTemplateForBroadcast('acc-1', pedido())]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(db.mensajes).toHaveLength(1);
    expect(a.messageId).toBeDefined();
    expect(b.messageId).toBe(a.messageId);
    // La ganadora termina en SENT; la perdedora solo ve el mensaje de la ganadora (SENT si ya terminó, o «en curso»).
    expect([a.status, b.status].filter((s) => s === 'SENT')).not.toHaveLength(0);
    expect([a.status, b.status].every((s) => s === 'SENT' || s === 'PENDING')).toBe(true);
  });

  it('la perdedora de la carrera no sube nada ni toca la conversación: el mensaje de la ganadora se crea antes de hablar con Meta', async () => {
    const { service, conversation, db } = montar();
    await Promise.all([service.sendTemplateForBroadcast('acc-1', pedido()), service.sendTemplateForBroadcast('acc-1', pedido())]);
    expect(conversation.update).toHaveBeenCalledTimes(1);
    expect(db.mensajes.filter((m) => m.clientId === 'bc:r1')).toHaveLength(1);
  });

  it('una llave de otra cuenta o de otra conversación no se confunde con esta', async () => {
    // c2 es de otra persona: con la misma persona y canal la llave sí cuenta como repetida (ver «la misma persona con otro chat»).
    const { service, send, db } = montar({ chats: [chatBase(), chatBase({ id: 'c2', personId: 'p2' })] });
    await service.sendTemplateForBroadcast('acc-1', pedido());
    await service.sendTemplateForBroadcast('acc-1', pedido({ conversationId: 'c2' }));
    expect(send).toHaveBeenCalledTimes(2);
    expect(db.mensajes.map((m) => m.conversationId)).toEqual(['c1', 'c2']);
    // Otra cuenta con la misma conversación y la misma llave: la conversación «no existe» para ella.
    const ajeno = await service.sendTemplateForBroadcast('acc-2', pedido());
    expect(ajeno).toMatchObject({ status: 'FAILED', reason: expect.stringMatching(/no existe/) });
    expect(ajeno.messageId).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('con la llave ya guardada en PENDING (el primer intento sigue en curso) devuelve exactamente {messageId, status: PENDING} y no llama a Meta (R30)', async () => {
    const { service, send, db } = montar();
    db.mensajes.push({ id: 'm-curso', accountId: 'acc-1', conversationId: 'c1', clientId: 'bc:r1', status: 'PENDING', externalId: null, error: null, errorCode: null });
    const r = await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(r).toEqual({ messageId: 'm-curso', status: 'PENDING' });
    expect(send).not.toHaveBeenCalled();
    expect(db.mensajes).toHaveLength(1);
  });

  describe('la misma persona con otro chat', () => {
    const previo = (extra: Fila = {}) => ({ id: 'm-x', accountId: 'acc-1', conversationId: 'c1', clientId: 'bc:r1', status: 'SENT', externalId: 'wamid.x', error: null, errorCode: null, ...extra });

    it('si el mensaje bc:r1 ya está en el chat X, una llamada con el chat Y de la misma persona y canal no llama a Meta y devuelve el de X', async () => {
      const { service, send, db } = montar({ chats: [chatBase(), chatBase({ id: 'c2' })] });
      db.mensajes.push(previo());
      const r = await service.sendTemplateForBroadcast('acc-1', pedido({ conversationId: 'c2' }));
      expect(send).not.toHaveBeenCalled();
      expect(r).toEqual({ messageId: 'm-x', status: 'SENT' });
      expect(db.mensajes).toHaveLength(1);
    });

    it('dos llamadas a la vez con la misma llave hacia los chats X e Y de la misma persona envían una sola vez', async () => {
      const { service, send, db } = montar({ chats: [chatBase(), chatBase({ id: 'c2' })] });
      const [a, b] = await Promise.all([service.sendTemplateForBroadcast('acc-1', pedido()), service.sendTemplateForBroadcast('acc-1', pedido({ conversationId: 'c2' }))]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(db.mensajes.filter((m) => m.clientId === 'bc:r1')).toHaveLength(1);
      expect(b.messageId).toBe(a.messageId);
    });

    it('la misma llave en un chat de otra persona, de otro canal o de otra cuenta no bloquea el envío', async () => {
      const { service, send, db } = montar({
        chats: [chatBase(), chatBase({ id: 'c-otra-persona', personId: 'p2' }), chatBase({ id: 'c-otro-canal', channelId: 'ch2' }), chatBase({ id: 'c-otra-cuenta', accountId: 'acc-2' })],
      });
      db.mensajes.push(previo({ id: 'm-1', conversationId: 'c-otra-persona' }), previo({ id: 'm-2', conversationId: 'c-otro-canal' }), previo({ id: 'm-3', conversationId: 'c-otra-cuenta', accountId: 'acc-2' }));
      const r = await service.sendTemplateForBroadcast('acc-1', pedido());
      expect(send).toHaveBeenCalledTimes(1);
      expect(r).toMatchObject({ status: 'SENT' });
      expect(r.messageId).not.toMatch(/^m-[123]$/);
    });
  });

  it('una llave que no es de difusión (sin el prefijo bc:) se rechaza', async () => {
    const { service, send } = montar();
    await expect(service.sendTemplateForBroadcast('acc-1', pedido({ clientId: 'cli-12345678' }))).rejects.toThrow();
    await expect(service.sendTemplateForBroadcast('acc-1', pedido({ clientId: 'bc:' }))).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('inbox.sendTemplateForBroadcast: resultado', () => {
  it('un rechazo devuelve motivo y errorCode, y repetir la llave no vuelve a enviar', async () => {
    const send = vi.fn().mockRejectedValue(new ChannelSendError('Número fuera de cupo', 131049));
    const { service, db } = montar({ send });
    const r = await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(r).toEqual({ messageId: db.mensajes[0]!.id, status: 'FAILED', reason: 'Número fuera de cupo', errorCode: 131049 });
    expect(await service.sendTemplateForBroadcast('acc-1', pedido())).toEqual(r);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('un rechazo sin código no inventa uno', async () => {
    const { service } = montar({ send: vi.fn().mockRejectedValue(new Error('Sin red')) });
    const r = await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(r).toMatchObject({ status: 'FAILED', reason: 'Sin red' });
    expect(r).not.toHaveProperty('errorCode');
  });

  it('una plantilla que ya no se puede preparar devuelve el motivo, sin mensaje y sin llamar a Meta', async () => {
    const { service, send, db } = montar({ prepare: async () => ({ ok: false, reason: 'La plantilla no está aprobada por Meta' }) });
    expect(await service.sendTemplateForBroadcast('acc-1', pedido())).toEqual({ status: 'FAILED', reason: 'La plantilla no está aprobada por Meta' });
    expect(send).not.toHaveBeenCalled();
    expect(db.mensajes).toHaveLength(0);
  });

  it('con varios huecos entrega todos los valores a la plantilla y al canal', async () => {
    const { service, send, prepare } = montar();
    const values = { 'header.titulo': 'Navidad', 'body.nombre': 'Ana', 'body.saldo': '$ 20.000' };
    await service.sendTemplateForBroadcast('acc-1', pedido({ values }));
    expect(prepare).toHaveBeenCalledWith('acc-1', 'ch1', { name: 'promo', language: 'es' }, expect.any(Function), undefined, undefined);
    expect(prepare.mock.calls[0]![3]({ slots: [] })).toEqual(values);
    expect(send.mock.calls[0]![2]).toMatchObject({ type: 'TEMPLATE', templateName: 'promo', templateLanguage: 'es', templateComponents: [{ type: 'body', values }] });
  });
});

describe('inbox.sendTemplateForBroadcast: el mensaje y el chat', () => {
  it('lleva la marca de difusión y conserva los botones; la llave es bc:<destinatario>', async () => {
    const { service, db } = montar();
    await service.sendTemplateForBroadcast('acc-1', pedido());
    const m = db.mensajes[0]!;
    expect(m).toMatchObject({ clientId: 'bc:r1', direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', templateName: 'promo', status: 'SENT' });
    expect(m.payload).toEqual({ buttons: ['Me interesa'], broadcast: { id: 'b1', name: 'Promo de diciembre', recipientId: 'r1' } });
    expect(broadcastMark(m)).toEqual({ broadcastId: 'b1', recipientId: 'r1' });
  });

  it('sin botones también lleva la marca', async () => {
    const { service, db } = montar({ prepare: async () => ({ ok: true, name: 'promo', language: 'es', body: 'Hola', buttons: [], components: [] }) });
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(db.mensajes[0]!.payload).toEqual({ broadcast: { id: 'b1', name: 'Promo de diciembre', recipientId: 'r1' } });
  });

  it('en un chat silencioso (resuelto) no avisa a ninguna pantalla ni toca otros chats; el chat no cambia de estado, no leídos ni responsable', async () => {
    const abierto = chatBase({ id: 'c-abierto', status: 'OPEN', unreadCount: 4, assigneeId: 'u1', lastMessageAt: new Date('2026-12-01T00:00:00Z') });
    const { service, realtime, events, conversation, db } = montar({ chats: [chatBase(), abierto] });
    const antesAbierto = structuredClone(abierto);
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(realtime.toAccount).not.toHaveBeenCalled();
    expect(realtime.toUser).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
    expect(conversation.update.mock.calls.map((c) => (c[0] as Fila).where.id)).toEqual(['c1']);
    expect(db.chats.find((c) => c.id === 'c-abierto')).toEqual(antesAbierto);
    expect(db.chats.find((c) => c.id === 'c1')).toMatchObject({ status: 'RESOLVED', unreadCount: 0, assigneeId: null, awaitingSince: null });
  });

  it('en un chat que ya está abierto el mensaje se muestra como cualquier envío, sin cambiar estado, no leídos ni responsable', async () => {
    const { service, realtime, db } = montar({ chats: [chatBase({ status: 'OPEN', unreadCount: 2, assigneeId: 'u1' })] });
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(realtime.toAccount.mock.calls.map((c) => c[1])).toEqual(['message.created', 'message.updated']);
    expect(db.chats[0]).toMatchObject({ status: 'OPEN', unreadCount: 2, assigneeId: 'u1' });
  });

  it('un chat en estado BOT no es silencioso: el mensaje sí se avisa a las pantallas', async () => {
    const { service, realtime, db } = montar({ chats: [chatBase({ status: 'BOT', unreadCount: 0 })] });
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(realtime.toAccount.mock.calls.map((c) => c[1])).toEqual(['message.created', 'message.updated']);
    expect(db.chats[0]).toMatchObject({ status: 'BOT', unreadCount: 0 });
  });

  it('la decisión silencioso/abierto se toma al crear el mensaje, bajo el candado del chat: una reapertura entre medias no lo deja callado', async () => {
    const { service, realtime, db, conversation } = montar();
    // Entre la lectura del chat para enviar y la creación del mensaje, alguien responde y el chat se reabre.
    const original = conversation.findFirstOrThrow.getMockImplementation()!;
    conversation.findFirstOrThrow.mockImplementation(async (args: Fila) => {
      const chat = await original(args);
      db.chats[0]!.status = 'OPEN';
      return chat;
    });
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(db.candados).toContain(CLAVE);
    expect(realtime.toAccount.mock.calls.map((c) => c[1])).toEqual(['message.created', 'message.updated']);
  });

  it('el envío normal del chat (sin marca de difusión) no toma el candado ni cambia su comportamiento', async () => {
    const { service, db, realtime } = montar();
    await service.deliver('acc-1', 'c1', { senderType: 'USER', type: 'TEXT', body: 'hola' });
    expect(db.candados).toEqual([]);
    expect(realtime.toAccount.mock.calls.map((c) => c[1])).toEqual(['message.created', 'message.updated']);
    expect(db.mensajes[0]!.payload).toBeUndefined();
  });

  it('avisa el estado SENT de la difusión con el destinatario', async () => {
    const { service, emitter } = montar();
    await service.sendTemplateForBroadcast('acc-1', pedido());
    expect(emitter.emit).toHaveBeenCalledWith('message.status', expect.objectContaining({ status: 'SENT', recipientId: 'r1', broadcastId: 'b1' }));
  });
});

describe('inbox.uploadBroadcastMedia: el archivo se sube una vez', () => {
  const archivo = { id: 'f1', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: 'image/png', fileName: 'promo.png', storageRef: 'ref-1', status: 'READY', sizeBytes: 11 };

  it('con archivo, 3 destinatarios provocan una sola subida a Meta y los 3 mensajes llevan el mismo identificador', async () => {
    const { service, channels, send, db } = montar({ archivos: [archivo], chats: [chatBase(), chatBase({ id: 'c2', personId: 'p2' }), chatBase({ id: 'c3', personId: 'p3' })] });
    const media = await service.uploadBroadcastMedia('acc-1', 'ch1', 'f1');
    expect(media).toEqual({ handle: 'MEDIA-UNA-VEZ', kind: 'IMAGE', mimeType: 'image/png', fileName: 'promo.png' });
    for (const [i, c] of ['c1', 'c2', 'c3'].entries()) {
      expect(await service.sendTemplateForBroadcast('acc-1', pedido({ conversationId: c, clientId: `bc:r${i + 1}`, media }))).toMatchObject({ status: 'SENT' });
    }
    expect(channels.uploadMedia).toHaveBeenCalledTimes(1);
    expect(db.adjuntos.map((a) => a.providerMediaId)).toEqual(['MEDIA-UNA-VEZ', 'MEDIA-UNA-VEZ', 'MEDIA-UNA-VEZ']);
    expect(send.mock.calls.map((c) => (c[2] as Fila).templateComponents)).toEqual(Array(3).fill(expect.arrayContaining([{ type: 'header', id: 'MEDIA-UNA-VEZ' }])));
  });

  it('el archivo se lee de la biblioteca de la cuenta y se sube por el canal pedido', async () => {
    const { service, channels, storage } = montar({ archivos: [archivo] });
    await service.uploadBroadcastMedia('acc-1', 'ch1', 'f1');
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'ref-1');
    expect(channels.findById).toHaveBeenCalledWith('acc-1', 'ch1');
    expect(channels.uploadMedia).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch1' }), expect.objectContaining({ mimeType: 'image/png', fileName: 'promo.png' }));
  });

  it('un archivo o un canal de otra cuenta responde «no existe» y no sube nada', async () => {
    const { service, channels } = montar({ archivos: [archivo, { ...archivo, id: 'f-ajeno', accountId: 'acc-2' }] });
    await expect(service.uploadBroadcastMedia('acc-1', 'ch1', 'f-ajeno')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.uploadBroadcastMedia('acc-1', 'ch-ajeno', 'f1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.uploadBroadcastMedia('acc-2', 'ch1', 'f-ajeno')).rejects.toBeInstanceOf(NotFoundException);
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it.each([
    ['pertenece a un mensaje (no es de la biblioteca)', { messageId: 'm-9' }],
    ['no está READY', { status: 'PENDING' }],
    ['no tiene storageRef', { storageRef: null }],
    ['es image/webp (un sticker)', { mimeType: 'image/webp' }],
  ])('un archivo que %s responde «no existe» y no sube nada', async (_nombre, cambio) => {
    const { service, channels, storage } = montar({ archivos: [{ ...archivo, ...cambio }] });
    await expect(service.uploadBroadcastMedia('acc-1', 'ch1', 'f1')).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.read).not.toHaveBeenCalled();
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it('el doble de archivos aplica el where completo: el archivo sano sí se encuentra', async () => {
    const { service } = montar({ archivos: [archivo] });
    await expect(service.uploadBroadcastMedia('acc-1', 'ch1', 'f1')).resolves.toMatchObject({ handle: 'MEDIA-UNA-VEZ' });
  });

  it('un archivo que no puede ir en un encabezado (audio) se rechaza antes de subirlo', async () => {
    const { service, channels } = montar({ archivos: [{ ...archivo, kind: 'AUDIO', mimeType: 'audio/ogg' }] });
    await expect(service.uploadBroadcastMedia('acc-1', 'ch1', 'f1')).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });

  it('un archivo cuyo contenido no es del tipo que dice se rechaza antes de subirlo', async () => {
    const { service, channels, storage } = montar({ archivos: [archivo] });
    storage.read.mockResolvedValue(Uint8Array.from([1, 2, 3, 4]));
    await expect(service.uploadBroadcastMedia('acc-1', 'ch1', 'f1')).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(channels.uploadMedia).not.toHaveBeenCalled();
  });
});
