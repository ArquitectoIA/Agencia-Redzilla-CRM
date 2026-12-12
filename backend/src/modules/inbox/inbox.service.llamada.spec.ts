import { InboxService } from './inbox.service.js';
import { duracionDeLlamada, textoDeLlamada } from './llamada-texto.js';

/** La fila de una llamada de WhatsApp en el chat (plan llamadas-fase-1-entrantes, T007). */
function montar(opciones: { duplicado?: { id: string; conversationId: string } | null; fila?: Record<string, unknown> | null; ultimo?: boolean } = {}) {
  const create = vi.fn(async (args: Record<string, any>) => ({ id: 'm1', conversationId: 'c1', ...args.data }));
  const messageUpdate = vi.fn(async (args: Record<string, any>) => ({ ...(opciones.fila ?? {}), ...args.data, senderUserId: null }));
  const conversationUpdate = vi.fn(async (args: Record<string, any>) => ({ id: 'c1', ...args.data }));
  const prisma = {
    person: { findUnique: vi.fn(async () => ({ blockedAt: null })) },
    message: {
      findUnique: vi.fn(async () => opciones.duplicado ?? null),
      findFirst: vi.fn(async () => opciones.fila ?? null),
      findMany: vi.fn(async () => []),
      create,
      update: messageUpdate,
    },
    conversation: {
      findFirst: vi.fn(async (args: Record<string, any>) => (args.select ? null : { id: 'c1', status: 'OPEN', assigneeId: 'u2', awaitingSince: null, referral: null })),
      update: conversationUpdate,
      updateMany: vi.fn(async (_args: Record<string, any>) => ({ count: opciones.ultimo === false ? 0 : 1 })),
      findFirstOrThrow: vi.fn(async () => ({ id: 'c1', lastMessagePreview: 'x' })),
    },
  };
  const publish = vi.fn();
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, { publish } as never, { touch: vi.fn() } as never, {} as never, {} as never);
  return { service, prisma, create, messageUpdate, publish, realtime };
}

const llamada = { channelId: 'ch1', personId: 'p1', callId: 'wacid.A1', timestamp: '2026-12-12T10:00:00Z' };

describe('InboxService.registrarLlamada', () => {
  it('guarda una fila de tipo CALL con el id de la llamada y la deja sonando', async () => {
    const { service, create } = montar();
    const r = await service.registrarLlamada('acc-1', llamada);
    expect(r).toEqual({ conversationId: 'c1', messageId: 'm1' });
    const data = create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ accountId: 'acc-1', direction: 'INBOUND', senderType: 'CONTACT', type: 'CALL', externalId: 'call:wacid.A1', body: 'Llamada entrante', status: 'RECEIVED' });
    expect(data.payload).toEqual({ kind: 'call', callId: 'wacid.A1', estado: 'RINGING' });
  });

  it('no avisa como un mensaje nuevo: ni bot, ni automatizaciones, ni avisos de mensaje', async () => {
    const { service, publish } = montar();
    await service.registrarLlamada('acc-1', llamada);
    expect(publish).not.toHaveBeenCalledWith('acc-1', 'message.received', expect.anything());
  });

  it('un aviso repetido de Meta devuelve la fila que ya existe y no crea otra', async () => {
    const { service, create } = montar({ duplicado: { id: 'm0', conversationId: 'c0' } });
    expect(await service.registrarLlamada('acc-1', llamada)).toEqual({ conversationId: 'c0', messageId: 'm0' });
    expect(create).not.toHaveBeenCalled();
  });
});

describe('InboxService.actualizarFilaLlamada', () => {
  const fila = { id: 'm1', accountId: 'acc-1', conversationId: 'c1', type: 'CALL', createdAt: new Date('2026-12-12T10:00:00Z'), payload: { kind: 'call', callId: 'wacid.A1', estado: 'RINGING' }, attachment: null };

  it('al terminar deja el estado, la duración y el texto «Llamada contestada · mm:ss» y avisa a la pantalla', async () => {
    const { service, messageUpdate, realtime } = montar({ fila });
    await service.actualizarFilaLlamada('acc-1', 'm1', { estado: 'ENDED', duracionSeg: 65 });
    const data = messageUpdate.mock.calls[0]![0].data;
    expect(data.body).toBe('Llamada contestada · 01:05');
    expect(data.payload).toEqual({ kind: 'call', callId: 'wacid.A1', estado: 'ENDED', duracionSeg: 65 });
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'message.updated', expect.objectContaining({ id: 'm1', body: 'Llamada contestada · 01:05' }));
  });

  it('la vista previa de la lista solo cambia si la llamada es el último mensaje del chat', async () => {
    const { service, prisma } = montar({ fila });
    await service.actualizarFilaLlamada('acc-1', 'm1', { estado: 'MISSED' });
    const args = prisma.conversation.updateMany.mock.calls[0]![0] as Record<string, any>;
    expect(args.where).toMatchObject({ id: 'c1', accountId: 'acc-1', lastMessageAt: fila.createdAt });
    expect(args.data).toEqual({ lastMessagePreview: 'Llamada no atendida' });
  });

  it('una fila de otra cuenta o que no es de llamada no se toca', async () => {
    const { service, messageUpdate } = montar({ fila: null });
    await service.actualizarFilaLlamada('acc-2', 'm1', { estado: 'ENDED' });
    expect(messageUpdate).not.toHaveBeenCalled();
  });

  it('la búsqueda de la fila lleva la cuenta y el tipo CALL (así no se toca la de otra cuenta ni un mensaje que no es llamada)', async () => {
    const { service, prisma } = montar({ fila });
    await service.actualizarFilaLlamada('acc-2', 'm1', { estado: 'ENDED' });
    expect((prisma.message.findFirst.mock.calls[0]![0] as Record<string, any>).where).toMatchObject({ id: 'm1', accountId: 'acc-2', type: 'CALL' });
  });
});

describe('InboxService.asignadaDe', () => {
  it('devuelve quién atiende el chat, solo dentro de la cuenta pedida', async () => {
    const findFirst = vi.fn(async (_args: Record<string, any>) => ({ assigneeId: 'u7' }));
    const service = new InboxService({ conversation: { findFirst } } as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    expect(await service.asignadaDe('acc-1', 'c1')).toBe('u7');
    expect(findFirst.mock.calls[0]![0].where).toEqual({ id: 'c1', accountId: 'acc-1' });
  });

  it('sin chat o sin asignado devuelve null', async () => {
    const service = new InboxService({ conversation: { findFirst: vi.fn(async () => null) } } as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    expect(await service.asignadaDe('acc-1', 'c9')).toBeNull();
  });
});

describe('Texto de la llamada', () => {
  it('cada estado tiene su frase y la duración va en mm:ss', () => {
    expect(duracionDeLlamada(5)).toBe('00:05');
    expect(duracionDeLlamada(3725)).toBe('62:05');
    expect(textoDeLlamada('RINGING')).toBe('Llamada entrante');
    expect(textoDeLlamada('ACCEPTED')).toBe('Llamada en curso');
    expect(textoDeLlamada('ENDED', 61)).toBe('Llamada contestada · 01:01');
    expect(textoDeLlamada('REJECTED')).toBe('Llamada rechazada');
    expect(textoDeLlamada('MISSED')).toBe('Llamada no atendida');
  });
});
