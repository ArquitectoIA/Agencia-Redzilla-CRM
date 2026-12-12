import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AiSuggestionsService } from './ai-suggestions.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

const ahora = new Date('2026-12-11T12:00:00Z');

function setup(f: { message?: Record<string, unknown> | null; pending?: Record<string, unknown> | null; updateCount?: number; rows?: { status: string; similarity: number | null }[]; createFails?: number } = {}) {
  let fallos = f.createFails ?? 0;
  const create = vi.fn(async (args: Record<string, any>) => {
    if (fallos-- > 0) throw Object.assign(new Error('unique'), { code: 'P2002' });
    return { id: 's2', ...args.data };
  });
  const updateMany = vi.fn(async (_a: Record<string, any>) => ({ count: f.updateCount ?? 1 }));
  const findFirst = vi.fn(async (_a: Record<string, any>) => (f.pending === undefined ? { id: 's1', text: 'Hola, con gusto te ayudo.', status: 'PENDING' } : f.pending));
  const findMany = vi.fn(async (_a: Record<string, any>) => f.rows ?? []);
  const groupBy = vi.fn(async (_a: Record<string, any>) => [
    { status: 'SENT_AS_IS', _count: { _all: 3 } },
    { status: 'UNUSED', _count: { _all: 1 } },
  ]);
  const prisma: Record<string, any> = { aiSuggestion: { create, updateMany, findFirst, findMany, groupBy } };
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma));
  const inbox = {
    messageForSystem: vi.fn(async () => (f.message === undefined ? { id: 'm1', conversationId: 'c1', type: 'TEXT', direction: 'OUTBOUND', senderType: 'USER', body: 'Hola, con gusto te ayudo.' } : f.message)),
    emitConversation: vi.fn(async () => undefined),
    // Los chats que esta persona puede ver: un asesor no ve los ajenos.
    visibleIds: vi.fn(async (ids: string[]) => ids.filter((id) => id !== 'ajeno')),
    get: vi.fn(async (id: string) => {
      if (id === 'ajeno') throw new NotFoundException('Conversación no encontrada');
      return { id };
    }),
  };
  const service = new AiSuggestionsService(prisma as never, inbox as never);
  const as = <T,>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, create, updateMany, findFirst, findMany, groupBy, inbox, as };
}

const enviado = { conversationId: 'c1', messageId: 'm1', senderType: 'USER', userId: 'u1' };
type Enviado = { conversationId: string; messageId: string; senderType: string; userId?: string };
const evento = (payload: Enviado) => ({ eventId: 'e1', accountId: 'acc-1', type: 'message.sent' as const, occurredAt: ahora.toISOString(), payload });

describe('Guardar una propuesta de la IA', () => {
  it('marca como reemplazada la pendiente anterior y crea la nueva, todo en una transacción', async () => {
    const { service, create, updateMany, prisma, inbox } = setup();
    const s = await service.create('acc-1', 'c1', { text: 'Hola', model: 'mock-small', source: 'TRAINING' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', status: 'PENDING' });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'SUPERSEDED' });
    expect(create.mock.calls[0][0].data).toMatchObject({ accountId: 'acc-1', conversationId: 'c1', source: 'TRAINING', text: 'Hola', model: 'mock-small' });
    expect(s.id).toBe('s2');
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('guarda quién pidió la sugerencia del botón', async () => {
    const { service, create } = setup();
    await service.create('acc-1', 'c1', { text: 'Hola', model: 'm', source: 'BUTTON', createdById: 'u1' });
    expect(create.mock.calls[0][0].data).toMatchObject({ source: 'BUTTON', createdById: 'u1' });
  });

  it('si otras peticiones crearon una pendiente a la vez, reintenta y no falla', async () => {
    const { service, create } = setup({ createFails: 3 });
    const s = await service.create('acc-1', 'c1', { text: 'Hola', model: 'm', source: 'TRAINING' });
    expect(create).toHaveBeenCalledTimes(4);
    expect(s.id).toBe('s2');
  });

  it('si sigue chocando después de 4 intentos, el error sube', async () => {
    const { service } = setup({ createFails: 4 });
    await expect(service.create('acc-1', 'c1', { text: 'Hola', model: 'm', source: 'TRAINING' })).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('Ver y descartar la propuesta pendiente', () => {
  it('busca solo la pendiente de esa conversación y cuenta', async () => {
    const { service, findFirst } = setup();
    await service.pending('acc-1', 'c1');
    expect(findFirst.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', status: 'PENDING' });
  });

  it('para una persona primero comprueba que puede ver el chat; si no, 404 y no consulta nada', async () => {
    const { service, as, findFirst } = setup();
    await expect(as(() => service.pendingForCurrentUser('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
    expect(await as(() => service.pendingForCurrentUser('c1'))).toMatchObject({ id: 's1' });
  });

  it('descartar la deja «no usada», con quién la descartó, y avisa a las pantallas', async () => {
    const { service, updateMany, inbox, as } = setup();
    await as(() => service.discard('c1'));
    expect(updateMany.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', status: 'PENDING' });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'UNUSED', resolvedById: 'u1' });
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('descartar sin ninguna pendiente no falla ni avisa', async () => {
    const { service, inbox, as } = setup({ updateCount: 0 });
    await expect(as(() => service.discard('c1'))).resolves.toBeUndefined();
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });

  it('descartar un chat que la persona no puede ver da 404', async () => {
    const { service, updateMany, as } = setup();
    await expect(as(() => service.discard('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe('Cuando el cliente vuelve a escribir', () => {
  it('la pendiente de esa conversación y cuenta queda reemplazada', async () => {
    const { service, updateMany, inbox } = setup();
    await service.onReceived({ eventId: 'e', accountId: 'acc-1', type: 'message.received', occurredAt: ahora.toISOString(), payload: { conversationId: 'c1' } });
    expect(updateMany.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', status: 'PENDING' });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'SUPERSEDED' });
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('si no había pendiente no avisa a nadie', async () => {
    const { service, inbox } = setup({ updateCount: 0 });
    await service.onReceived({ eventId: 'e', accountId: 'acc-1', type: 'message.received', occurredAt: ahora.toISOString(), payload: { conversationId: 'c1' } });
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });
});

describe('Cuando una persona envía un mensaje', () => {
  it('el mismo texto resuelve la pendiente como «enviada igual», con el mensaje y quién lo envió', async () => {
    const { service, updateMany, inbox } = setup();
    await service.onSent(evento(enviado));
    expect(inbox.messageForSystem).toHaveBeenCalledWith('acc-1', 'm1');
    const args = updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: 's1', status: 'PENDING' });
    expect(args.data).toMatchObject({ status: 'SENT_AS_IS', finalText: 'Hola, con gusto te ayudo.', similarity: 1, messageId: 'm1', resolvedById: 'u1' });
    expect(inbox.emitConversation).toHaveBeenCalledWith('acc-1', 'c1');
  });

  it('un texto cambiado un poco queda «editada» con su parecido', async () => {
    const { service, updateMany } = setup({ message: { id: 'm1', conversationId: 'c1', type: 'TEXT', senderType: 'USER', body: 'Hola, con gusto te ayudo hoy.' } });
    await service.onSent(evento(enviado));
    const data = updateMany.mock.calls[0][0].data;
    expect(data.status).toBe('EDITED');
    expect(data.similarity).toBeGreaterThan(0.8);
    expect(data.finalText).toBe('Hola, con gusto te ayudo hoy.');
  });

  it('un texto sin relación deja la propuesta «no usada»', async () => {
    const { service, updateMany } = setup({ message: { id: 'm1', conversationId: 'c1', type: 'TEXT', senderType: 'USER', body: 'Nos vemos mañana en la reunión del equipo.' } });
    await service.onSent(evento(enviado));
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'UNUSED' });
  });

  it('solo mira la pendiente de esa conversación y cuenta', async () => {
    const { service, findFirst } = setup();
    await service.onSent(evento(enviado));
    expect(findFirst.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', conversationId: 'c1', status: 'PENDING' });
  });

  it('no hace nada si lo envió la IA o el sistema, si es una nota o si el mensaje no se encuentra', async () => {
    for (const caso of [
      { payload: { ...enviado, senderType: 'AI' }, message: undefined },
      { payload: { ...enviado, senderType: 'SYSTEM' }, message: undefined },
      { payload: enviado, message: { id: 'm1', conversationId: 'c1', type: 'NOTE', senderType: 'USER', body: 'nota' } },
      { payload: enviado, message: { id: 'm1', conversationId: 'c1', type: 'TEXT', senderType: 'USER', body: null } },
      { payload: enviado, message: null },
      { payload: enviado, message: { id: 'm1', conversationId: 'c1', type: 'TEXT', senderType: 'USER', body: 'Hola', clientId: 'sm:r1' } },
      { payload: enviado, message: { id: 'm1', conversationId: 'c1', type: 'TEXT', senderType: 'USER', body: 'Hola', clientId: 'bc:b1' } },
      { payload: enviado, message: { id: 'm1', conversationId: 'otro-chat', type: 'TEXT', senderType: 'USER', body: 'Hola, con gusto te ayudo.' } },
    ]) {
      const { service, updateMany } = setup({ message: caso.message as never });
      await service.onSent(evento(caso.payload));
      expect(updateMany).not.toHaveBeenCalled();
    }
  });

  it('si no hay pendiente no resuelve nada', async () => {
    const { service, updateMany, inbox } = setup({ pending: null });
    await service.onSent(evento(enviado));
    expect(updateMany).not.toHaveBeenCalled();
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });

  it('si otra resolución ganó (cuenta 0), no avisa dos veces', async () => {
    const { service, inbox } = setup({ updateCount: 0 });
    await service.onSent(evento(enviado));
    expect(inbox.emitConversation).not.toHaveBeenCalled();
  });
});

describe('Estadísticas de acierto', () => {
  it('toma las 50 resueltas más recientes de la cuenta y calcula el acierto', async () => {
    const rows = [
      { status: 'SENT_AS_IS', similarity: 1 },
      { status: 'EDITED', similarity: 0.9 },
      { status: 'UNUSED', similarity: 0 },
      { status: 'SUPERSEDED', similarity: null },
    ];
    const { service, findMany, groupBy } = setup({ rows });
    const s = await service.stats('acc-1');
    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ accountId: 'acc-1', status: { not: 'PENDING' } });
    expect(args.orderBy).toEqual({ resolvedAt: 'desc' });
    expect(args.take).toBe(50);
    expect(groupBy.mock.calls[0][0].where).toEqual({ accountId: 'acc-1' });
    expect(s).toMatchObject({ resolved: 4, hits: 2, accuracy: 0.5, ready: false, windowSize: 50 });
    expect(s.counts).toEqual({ PENDING: 0, SENT_AS_IS: 3, EDITED: 0, UNUSED: 1, SUPERSEDED: 0 });
  });
});

describe('Chats con una propuesta esperando (para marcarlos en la lista)', () => {
  it('devuelve solo los chats pendientes que esta persona puede ver', async () => {
    const { service, findMany, inbox, as } = setup();
    findMany.mockResolvedValueOnce([{ conversationId: 'c1' }, { conversationId: 'ajeno' }, { conversationId: 'c3' }] as never);
    const ids = await as(() => service.pendingConversationIds());
    expect(findMany.mock.calls[0][0].where).toEqual({ accountId: 'acc-1', status: 'PENDING' });
    expect(inbox.visibleIds).toHaveBeenCalledWith(['c1', 'ajeno', 'c3']);
    expect(ids).toEqual(['c1', 'c3']);
  });

  it('sin propuestas pendientes devuelve vacío', async () => {
    const { service, as } = setup();
    expect(await as(() => service.pendingConversationIds())).toEqual([]);
  });
});
