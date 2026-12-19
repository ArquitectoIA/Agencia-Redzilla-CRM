import type { PhoneMessage } from '../channels/channel-adapter.js';
import { InboxService } from './inbox.service.js';
import { EchoBeforeMessageError } from './inbox.types.js';

/**
 * B2 · Lo que se escribe desde la app WhatsApp Business del teléfono. El eco es saliente: pausa a la IA y apaga el reloj de
 * atención, pero no abre la ventana de 24 h ni dispara «mensaje recibido». El historial entra en silencio y con su fecha original.
 */
const ECO: PhoneMessage = {
  accountId: 'acc',
  channelId: 'ch1',
  externalMessageId: 'wamid.eco',
  contact: { identifiers: [{ type: 'PHONE', value: '573001234567' }] },
  direction: 'OUTBOUND',
  type: 'TEXT',
  body: 'Hola desde el cel',
  timestamp: '2026-12-19T15:00:00.000Z',
  imported: false,
};
const HISTORIAL = (extra: Partial<PhoneMessage> = {}): PhoneMessage => ({ ...ECO, externalMessageId: 'wamid.h1', timestamp: '2026-10-01T10:00:00.000Z', imported: true, ...extra });

function setup(f: { existente?: unknown; chat?: Record<string, unknown> | null; enCurso?: boolean; entrenando?: boolean } = {}) {
  const chat = f.chat === undefined ? { id: 'c1', accountId: 'acc', personId: 'p1', channelId: 'ch1', status: 'BOT', aiState: 'ATTENDING', awaitingSince: new Date('2026-12-19T14:00:00Z'), slaDueAt: new Date('2026-12-19T14:30:00Z'), firstResponseAt: null, lastMessageAt: new Date('2026-12-19T14:00:00Z'), lastInboundAt: new Date('2026-12-19T14:00:00Z'), unreadCount: 3 } : f.chat;
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'm1', ...data }));
  const conversationCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'c-nuevo', status: 'BOT', aiState: 'ATTENDING', awaitingSince: null, slaDueAt: null, firstResponseAt: null, lastMessageAt: null, lastInboundAt: null, unreadCount: 0, ...data }));
  const conversationUpdate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...chat, ...data }));
  const updateMany = vi.fn().mockResolvedValue({ count: 1 });
  const prisma: Record<string, unknown> = {
    message: {
      findUnique: vi.fn().mockResolvedValue(f.existente ?? null),
      findFirst: vi.fn().mockResolvedValue(f.enCurso ? { id: 'pend' } : null),
      create,
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'orig', ...data })),
    },
    conversation: { findFirst: vi.fn().mockResolvedValue(chat), findUniqueOrThrow: vi.fn().mockResolvedValue(chat ?? { lastInboundAt: null, lastMessageAt: new Date(0) }), create: conversationCreate, update: conversationUpdate, updateMany },
    aiAgentConfig: { findUnique: vi.fn().mockResolvedValue(f.entrenando === undefined ? null : { trainingMode: f.entrenando }) },
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const events = { publish: vi.fn() };
  const channels = { touch: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, events as never, channels as never, {} as never, {} as never);
  const nota = vi.spyOn(service as never as { addSystemNote: () => Promise<void> }, 'addSystemNote').mockResolvedValue(undefined);
  return { service, create, conversationCreate, conversationUpdate, updateMany, realtime, events, nota, prisma };
}

describe('InboxService.ingestFromPhone · eco en vivo', () => {
  it('guarda un mensaje saliente de una persona, marcado «desde el teléfono», con la hora real', async () => {
    const { service, create } = setup();
    await service.ingestFromPhone(ECO, 'p1');
    expect(create.mock.calls[0]![0].data).toMatchObject({ accountId: 'acc', conversationId: 'c1', direction: 'OUTBOUND', senderType: 'USER', status: 'SENT', fromPhone: true, imported: false, externalId: 'wamid.eco', body: 'Hola desde el cel', createdAt: new Date(ECO.timestamp) });
    expect(create.mock.calls[0]![0].data.senderUserId).toBeUndefined();
  });

  it('pausa a la IA, apaga el reloj de atención y los sin leer, y deja la nota', async () => {
    const { service, conversationUpdate, nota } = setup();
    await service.ingestFromPhone(ECO, 'p1');
    const data = conversationUpdate.mock.calls[0]![0].data;
    expect(data).toMatchObject({ aiState: 'PAUSED', awaitingSince: null, slaDueAt: null, unreadCount: 0, status: 'OPEN', hiddenAt: null, firstResponseAt: new Date(ECO.timestamp) });
    expect(nota).toHaveBeenCalledWith('acc', 'c1', expect.stringContaining('desde el teléfono'));
  });

  it('NO abre la ventana de 24 h (no toca lastInboundAt) y no cambia al asesor', async () => {
    const { service, conversationUpdate } = setup();
    await service.ingestFromPhone(ECO, 'p1');
    const data = conversationUpdate.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('lastInboundAt');
    expect(data).not.toHaveProperty('assigneeId');
  });

  it('NO dispara «mensaje recibido» ni ningún otro aviso interno', async () => {
    const { service, events } = setup();
    await service.ingestFromPhone(ECO, 'p1');
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('avisa a las pantallas: mensaje nuevo y chat actualizado', async () => {
    const { service, realtime } = setup();
    await service.ingestFromPhone(ECO, 'p1');
    expect(realtime.toAccount.mock.calls.map((c) => c[1])).toEqual(['message.created', 'conversation.updated']);
  });

  it('en modo entrenamiento la IA no se pausa (igual que cuando responde una persona en Redzy), pero el reloj sí se apaga', async () => {
    const { service, conversationUpdate, nota } = setup({ entrenando: true });
    await service.ingestFromPhone(ECO, 'p1');
    const data = conversationUpdate.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('aiState');
    expect(data).toMatchObject({ awaitingSince: null, slaDueAt: null, unreadCount: 0 });
    expect(nota).not.toHaveBeenCalled();
  });

  it('un chat que la IA ya no atendía no cambia de estado ni deja nota', async () => {
    const { service, conversationUpdate, nota } = setup({ chat: { id: 'c1', status: 'OPEN', aiState: 'PAUSED', awaitingSince: null, slaDueAt: null, firstResponseAt: new Date('2026-12-01'), lastMessageAt: new Date('2026-12-19T14:00:00Z'), unreadCount: 0 } });
    await service.ingestFromPhone(ECO, 'p1');
    expect(conversationUpdate.mock.calls[0]![0].data).not.toHaveProperty('aiState');
    expect(nota).not.toHaveBeenCalled();
  });

  it('un eco que se procesa tarde NO borra la espera de un cliente que escribió después, ni retrocede el último mensaje', async () => {
    const { service, conversationUpdate } = setup({ chat: { id: 'c1', accountId: 'acc', personId: 'p1', channelId: 'ch1', status: 'BOT', aiState: 'ATTENDING', awaitingSince: new Date('2026-12-19T15:05:00Z'), slaDueAt: new Date('2026-12-19T15:35:00Z'), firstResponseAt: null, lastMessageAt: new Date('2026-12-19T15:05:00Z'), lastInboundAt: new Date('2026-12-19T15:05:00Z'), unreadCount: 1 } });
    await service.ingestFromPhone(ECO, 'p1'); // el eco es de las 15:00; el cliente escribió a las 15:05
    const data = conversationUpdate.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('awaitingSince');
    expect(data).not.toHaveProperty('slaDueAt');
    expect(data).not.toHaveProperty('unreadCount');
    expect(data).not.toHaveProperty('lastMessageAt');
    expect(data.aiState).toBe('PAUSED');
  });

  it('si no hay que pausar, no escribe el estado de la IA (no pisa un cambio hecho mientras tanto)', async () => {
    const { service, conversationUpdate } = setup({ entrenando: true });
    await service.ingestFromPhone(ECO, 'p1');
    expect(conversationUpdate.mock.calls[0]![0].data).not.toHaveProperty('aiState');
  });

  it('la primera respuesta ya registrada no se pisa', async () => {
    const antes = new Date('2026-12-01T00:00:00Z');
    const { service, conversationUpdate } = setup({ chat: { id: 'c1', status: 'OPEN', aiState: 'PAUSED', awaitingSince: null, slaDueAt: null, firstResponseAt: antes, lastMessageAt: new Date('2026-12-19T14:00:00Z'), unreadCount: 0 } });
    await service.ingestFromPhone(ECO, 'p1');
    expect(conversationUpdate.mock.calls[0]![0].data.firstResponseAt).toEqual(antes);
  });

  it('sin chat abierto con esa persona crea uno (silencioso) y lo deja pausado', async () => {
    const { service, conversationCreate, conversationUpdate } = setup({ chat: null });
    await service.ingestFromPhone(ECO, 'p1');
    expect(conversationCreate).toHaveBeenCalledOnce();
    expect(conversationCreate.mock.calls[0]![0].data).toMatchObject({ accountId: 'acc', personId: 'p1', channelId: 'ch1' });
    expect(conversationUpdate.mock.calls[0]![0].data.aiState).toBe('PAUSED');
  });

  describe('no repetir lo que Redzy ya envió', () => {
    it('si el identificador ya está guardado (Redzy lo envió, o Meta reenvía el aviso) no se crea otro mensaje', async () => {
      const { service, create } = setup({ existente: { id: 'm-viejo' } });
      expect(await service.ingestFromPhone(ECO, 'p1')).toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('si el aviso llega antes de que Redzy guarde su identificador (hay un envío en curso), pide reintento en vez de duplicar', async () => {
      const { service, create } = setup({ enCurso: true });
      await expect(service.ingestFromPhone(ECO, 'p1')).rejects.toBeInstanceOf(EchoBeforeMessageError);
      expect(create).not.toHaveBeenCalled();
    });

    it('al agotar los reintentos se guarda igual (era un mensaje del teléfono y coincidió con un envío de Redzy)', async () => {
      const { service, create } = setup({ enCurso: true });
      await service.ingestFromPhone(ECO, 'p1', { sinEsperar: true });
      expect(create).toHaveBeenCalledOnce();
    });
  });

  describe('editar y borrar desde el teléfono', () => {
    it('una edición cambia el texto del mensaje original y avisa a las pantallas', async () => {
      const { service, prisma, create, realtime } = setup({ existente: { id: 'orig', accountId: 'acc', payload: null } });
      await service.ingestFromPhone({ ...ECO, externalMessageId: 'wamid.edit', edit: { originalExternalId: 'wamid.eco', body: 'corregido' } }, 'p1');
      expect((prisma.message as { update: { mock: { calls: unknown[][] } } }).update.mock.calls[0]![0]).toMatchObject({ where: { id: 'orig' }, data: { body: 'corregido' } });
      expect(create).not.toHaveBeenCalled();
      expect(realtime.toAccount.mock.calls[0]![1]).toBe('message.updated');
    });

    it('un borrado quita el texto y deja la marca de retirado', async () => {
      const { service, prisma } = setup({ existente: { id: 'orig', accountId: 'acc', payload: { kind: 'x' } } });
      await service.ingestFromPhone({ ...ECO, externalMessageId: 'wamid.rev', revoke: { originalExternalId: 'wamid.eco' } }, 'p1');
      expect((prisma.message as { update: { mock: { calls: unknown[][] } } }).update.mock.calls[0]![0]).toMatchObject({ data: { body: null, payload: { kind: 'x', revoked: true } } });
    });

    it('una edición cuyo original aún no está guardado pide reintento; en el último intento se descarta sin fallar', async () => {
      const { service, prisma } = setup();
      const edicion = { ...ECO, externalMessageId: 'wamid.edit', edit: { originalExternalId: 'wamid.eco', body: 'x' } };
      await expect(service.ingestFromPhone(edicion, 'p1')).rejects.toMatchObject({ code: 'ECHO_BEFORE_MESSAGE' });
      await expect(service.ingestFromPhone(edicion, 'p1', { sinEsperar: true })).resolves.toBeNull();
      expect((prisma.message as { update: { mock: { calls: unknown[][] } } }).update).not.toHaveBeenCalled();
    });

    it('editar o borrar un mensaje que no existe (último intento) no hace nada ni falla', async () => {
      const { service, prisma, create } = setup();
      await expect(service.ingestFromPhone({ ...ECO, revoke: { originalExternalId: 'wamid.nada' } }, 'p1', { sinEsperar: true })).resolves.toBeNull();
      expect((prisma.message as { update: { mock: { calls: unknown[][] } } }).update).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });
  });
});

describe('InboxService.ingestFromPhone · historial', () => {
  it('entra con su fecha original, sin sin leer, sin reloj, sin IA y sin avisos', async () => {
    const { service, create, conversationUpdate, events, nota, realtime } = setup();
    await service.ingestFromPhone(HISTORIAL({ status: 'READ' }), 'p1');
    expect(create.mock.calls[0]![0].data).toMatchObject({ direction: 'OUTBOUND', imported: true, fromPhone: true, status: 'READ', createdAt: new Date('2026-10-01T10:00:00.000Z') });
    // El estado del chat (IA, reloj, sin leer) no se toca nunca con un mensaje del historial.
    expect(conversationUpdate).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
    expect(nota).not.toHaveBeenCalled();
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });

  it('un mensaje del cliente del historial es entrante, recibido, y no marca «desde el teléfono»', async () => {
    const { service, create } = setup();
    await service.ingestFromPhone(HISTORIAL({ direction: 'INBOUND' }), 'p1');
    expect(create.mock.calls[0]![0].data).toMatchObject({ direction: 'INBOUND', senderType: 'CONTACT', status: 'RECEIVED', fromPhone: false, imported: true });
  });

  it('solo adelanta el último mensaje y la ventana de 24 h si es más nuevo (comparado en la propia actualización); nunca sin leer ni reloj', async () => {
    const { service, updateMany } = setup();
    await service.ingestFromPhone(HISTORIAL({ direction: 'INBOUND' }), 'p1');
    const ts = new Date('2026-10-01T10:00:00.000Z');
    expect(updateMany.mock.calls[0]![0]).toMatchObject({ where: { id: 'c1', accountId: 'acc', lastMessageAt: { lt: ts } }, data: { lastMessageAt: ts } });
    expect(updateMany.mock.calls[1]![0]).toMatchObject({ where: { id: 'c1', accountId: 'acc', OR: [{ lastInboundAt: null }, { lastInboundAt: { lt: ts } }] }, data: { lastInboundAt: ts } });
    for (const [llamada] of updateMany.mock.calls) for (const k of ['unreadCount', 'awaitingSince', 'slaDueAt', 'aiState', 'status']) expect(llamada.data).not.toHaveProperty(k);
  });

  it('un mensaje saliente del historial no toca la ventana de 24 h', async () => {
    const { service, updateMany } = setup();
    await service.ingestFromPhone(HISTORIAL(), 'p1');
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0]![0].data).not.toHaveProperty('lastInboundAt');
  });

  it('un chat nuevo del historial nace con la fecha del primer mensaje', async () => {
    const { service, conversationCreate } = setup({ chat: null });
    await service.ingestFromPhone(HISTORIAL(), 'p1');
    expect(conversationCreate.mock.calls[0]![0].data.createdAt).toEqual(new Date('2026-10-01T10:00:00.000Z'));
  });

  it('un lote repetido de Meta no duplica nada', async () => {
    const { service, create } = setup({ existente: { id: 'ya' } });
    expect(await service.ingestFromPhone(HISTORIAL(), 'p1')).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('el historial no espera envíos en curso (no es un eco)', async () => {
    const { service, create } = setup({ enCurso: true });
    await service.ingestFromPhone(HISTORIAL(), 'p1');
    expect(create).toHaveBeenCalledOnce();
  });
});
