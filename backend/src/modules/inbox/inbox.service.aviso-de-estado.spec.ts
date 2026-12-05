import { Logger } from '@nestjs/common';
import { InboxService } from './inbox.service.js';
import { ChannelSendError } from '../channels/channel-adapter.js';
import { StatusBeforeMessageError } from './inbox.types.js';

/**
 * T03 — código de error de Meta y aviso interno `message.status` (solo mensajes de difusión, sin outbox).
 * El aviso se emite dentro de la app con el emisor de eventos; no pasa por `EventsService.publish`.
 */
const difusion = { payload: { broadcast: { id: 'b1', name: 'Promo' } }, clientId: 'bc:r1' };

const cede = () => new Promise<void>((r) => setImmediate(r));

/**
 * El mensaje vive en `fila`. Las lecturas y escrituras ceden el turno (la red) para que dos llamadas a la vez se crucen;
 * `updateMany` comprueba y escribe sin ceder, como una sola sentencia de la base.
 */
function setup(mensaje: Record<string, unknown> = {}, opciones: { sinMensaje?: boolean } = {}) {
  const base = { id: 'm1', accountId: 'acc', conversationId: 'c1', direction: 'OUTBOUND', status: 'SENT', externalId: 'wamid.1', error: null, errorCode: null, ...mensaje };
  const fila: Record<string, any> = { ...base };
  const prisma = {
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { identifiers: [{ type: 'PHONE', value: '573001112233', retiredAt: null, createdAt: new Date('2026-01-01') }] } }),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      create: vi.fn().mockResolvedValue({ ...base, status: 'PENDING' }),
      findUnique: vi.fn(async () => {
        await cede();
        return opciones.sinMensaje ? null : { ...fila };
      }),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        await cede();
        Object.assign(fila, data);
        return { ...fila };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { accountId: string; externalId: string; status: { in: string[] } }; data: Record<string, unknown> }) => {
        await cede();
        if (opciones.sinMensaje || where.accountId !== fila.accountId || where.externalId !== fila.externalId || !where.status.in.includes(fila.status)) return { count: 0 };
        Object.assign(fila, data);
        return { count: 1 };
      }),
    },
    user: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const send = vi.fn().mockResolvedValue({ externalId: 'wamid.sent' });
  const emitter = { emit: vi.fn() };
  const events = { publish: vi.fn() };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, {
    prisma,
    logger: new Logger('InboxService'),
    emitter,
    events,
    channels: { adapter: () => ({ recipientIdentifier: ['PHONE', 'BSUID'] }), send },
    realtime: { toAccount: vi.fn() },
  });
  return { service, prisma, send, emitter, events, fila };
}
const deliver = (service: InboxService) => service.deliver('acc', 'c1', { senderType: 'SYSTEM', type: 'TEMPLATE', body: 'hola' });

describe('InboxService.deliver: código de error y aviso de estado', () => {
  it('al fallar el envío guarda el código de Meta en Message.errorCode', async () => {
    const { service, send, prisma } = setup();
    send.mockRejectedValue(new ChannelSendError('Invalid parameter (código 131026)', 131026));
    await deliver(service);
    expect(prisma.message.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', errorCode: 131026 }) }));
  });

  it('un fallo sin código (por ejemplo, sin identificador) no inventa uno', async () => {
    const { service, send, prisma } = setup();
    send.mockRejectedValue(new Error('La persona no tiene un identificador para este canal'));
    await deliver(service);
    const data = prisma.message.update.mock.calls[0]![0].data;
    expect(data.status).toBe('FAILED');
    expect(data.errorCode).toBeUndefined();
  });

  it('un mensaje de difusión que falla avisa FAILED con errorCode, broadcastId y recipientId', async () => {
    const { service, send, emitter } = setup(difusion);
    send.mockRejectedValue(new ChannelSendError('rechazado', 131049));
    await deliver(service);
    expect(emitter.emit).toHaveBeenCalledTimes(1);
    expect(emitter.emit).toHaveBeenCalledWith('message.status', { accountId: 'acc', messageId: 'm1', recipientId: 'r1', status: 'FAILED', errorCode: 131049, reason: 'rechazado', broadcastId: 'b1' });
  });

  it('un mensaje de difusión enviado avisa SENT', async () => {
    const { service, emitter } = setup(difusion);
    await deliver(service);
    expect(emitter.emit).toHaveBeenCalledWith('message.status', expect.objectContaining({ status: 'SENT', recipientId: 'r1', broadcastId: 'b1', messageId: 'm1' }));
  });

  it('un mensaje sin marca de difusión no avisa', async () => {
    const { service, send, emitter } = setup();
    await deliver(service);
    send.mockRejectedValue(new ChannelSendError('x', 1));
    await deliver(service);
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('el aviso no escribe en el outbox', async () => {
    const { service, events } = setup(difusion);
    await deliver(service);
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe('InboxService.updateStatusByExternalId: código de error y aviso de estado', () => {
  it('un estado fallido guarda el código de Meta', async () => {
    const { service, prisma } = setup();
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(prisma.message.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'FAILED', error: 'motivo', errorCode: 131026 } }));
  });

  it('un estado fallido de difusión avisa con errorCode, broadcastId y recipientId', async () => {
    const { service, emitter } = setup(difusion);
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(emitter.emit).toHaveBeenCalledWith('message.status', { accountId: 'acc', messageId: 'm1', recipientId: 'r1', status: 'FAILED', errorCode: 131026, reason: 'motivo', broadcastId: 'b1' });
  });

  it.each(['DELIVERED', 'READ'] as const)('un estado %s de difusión avisa sin errorCode', async (estado) => {
    const { service, emitter } = setup(difusion);
    await service.updateStatusByExternalId('acc', 'wamid.1', estado);
    expect(emitter.emit).toHaveBeenCalledTimes(1);
    const [, payload] = emitter.emit.mock.calls[0]!;
    expect(payload).toMatchObject({ status: estado, recipientId: 'r1', broadcastId: 'b1' });
    expect(payload.errorCode).toBeUndefined();
  });

  it('un estado repetido no emite dos veces', async () => {
    const { service, emitter } = setup({ ...difusion, status: 'DELIVERED' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED');
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('un FAILED repetido no emite ni vuelve a escribir', async () => {
    const { service, emitter, fila } = setup({ ...difusion, status: 'FAILED', error: 'primero', errorCode: 1 });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(emitter.emit).not.toHaveBeenCalled();
    expect(fila).toMatchObject({ status: 'FAILED', error: 'primero', errorCode: 1 });
  });

  it.each(['DELIVERED', 'READ'])('un FAILED no pisa un mensaje %s', async (actual) => {
    const { service, emitter, fila } = setup({ ...difusion, status: actual });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(fila.status).toBe(actual);
    expect(fila.errorCode).toBeNull();
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('un FAILED sobre un mensaje enviado sí se guarda', async () => {
    const { service, fila } = setup({ status: 'SENT' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(fila).toMatchObject({ status: 'FAILED', errorCode: 131026 });
  });

  it('un mensaje sin marca de difusión no emite', async () => {
    const { service, emitter } = setup({ status: 'SENT' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('el aviso no escribe en el outbox', async () => {
    const { service, events } = setup(difusion);
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('con marca de difusión pero sin llave de destinatario no emite', async () => {
    const { service, emitter } = setup({ payload: { broadcast: { id: 'b1', name: 'x' } }, clientId: 'otra-cosa' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(emitter.emit).not.toHaveBeenCalled();
  });
});

describe('InboxService.updateStatusByExternalId: escritura atómica (el trabajo corre con concurrencia 8)', () => {
  const avisos = (emitter: { emit: { mock: { calls: unknown[][] } } }) => emitter.emit.mock.calls.map((c) => (c[1] as { status: string }).status);

  it('dos llamadas a la vez con el mismo estado emiten una sola vez', async () => {
    const { service, emitter } = setup(difusion);
    await Promise.all([service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED'), service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED')]);
    expect(avisos(emitter)).toEqual(['DELIVERED']);
  });

  it('la escritura es condicional: solo cambia un mensaje de la cuenta, con ese identificador y en un estado anterior', async () => {
    const { service, prisma } = setup(difusion);
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(prisma.message.updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc', externalId: 'wamid.1', status: { in: ['PENDING', 'SENT', 'DELIVERED'] } }, data: { status: 'READ', error: undefined } });
  });

  it.each([
    ['SENT', ['PENDING']],
    ['DELIVERED', ['PENDING', 'SENT']],
    ['READ', ['PENDING', 'SENT', 'DELIVERED']],
    ['FAILED', ['PENDING', 'SENT']],
  ] as const)('un estado %s solo puede venir de %j', async (nuevo, previos) => {
    const { service, prisma } = setup(difusion, {});
    await service.updateStatusByExternalId('acc', 'wamid.1', nuevo, 'x');
    expect((prisma.message.updateMany.mock.calls[0]![0] as { where: { status: { in: string[] } } }).where.status.in).toEqual(previos);
  });

  it('READ y DELIVERED a la vez no retroceden: queda READ aunque DELIVERED termine después', async () => {
    const { service, fila, emitter } = setup(difusion);
    await Promise.all([service.updateStatusByExternalId('acc', 'wamid.1', 'READ'), service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED')]);
    expect(fila.status).toBe('READ');
    expect(avisos(emitter)).toEqual(['READ']);
  });

  it('FAILED a la vez con READ no pisa READ', async () => {
    const { service, fila, emitter } = setup(difusion);
    await Promise.all([service.updateStatusByExternalId('acc', 'wamid.1', 'READ'), service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'tarde', 131026)]);
    expect(fila).toMatchObject({ status: 'READ', errorCode: null });
    expect(avisos(emitter)).toEqual(['READ']);
  });

  it('el aviso a la pantalla lleva el mensaje completo leído después de la escritura', async () => {
    const { service, prisma } = setup(difusion);
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(prisma.message.findUnique).toHaveBeenLastCalledWith(expect.objectContaining({ where: { accountId_externalId: { accountId: 'acc', externalId: 'wamid.1' } }, include: expect.anything() }));
  });
});

describe('El aviso interno no puede dañar el envío ni el estado', () => {
  const oyenteQueFalla = (emitter: { emit: ReturnType<typeof vi.fn> }) => emitter.emit.mockImplementation(() => {
    throw new Error('oyente roto');
  });

  it('un oyente que lanza al avisar SENT no cambia el mensaje a FAILED ni tumba el envío', async () => {
    const { service, emitter, fila, prisma } = setup(difusion);
    oyenteQueFalla(emitter);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const mensaje = await deliver(service);
    expect(mensaje.status).toBe('SENT');
    expect(fila.status).toBe('SENT');
    expect(prisma.message.update).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('oyente roto'));
    warn.mockRestore();
  });

  it('un oyente que lanza al avisar FAILED tampoco tumba el envío', async () => {
    const { service, emitter, send } = setup(difusion);
    send.mockRejectedValue(new ChannelSendError('rechazado', 131049));
    oyenteQueFalla(emitter);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(deliver(service)).resolves.toMatchObject({ status: 'FAILED', errorCode: 131049 });
    warn.mockRestore();
  });

  it('un oyente que lanza al avisar un estado de Meta no cambia lo guardado y el trabajo termina bien', async () => {
    const { service, emitter, fila } = setup(difusion);
    oyenteQueFalla(emitter);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(service.updateStatusByExternalId('acc', 'wamid.1', 'READ')).resolves.toBeUndefined();
    expect(fila.status).toBe('READ');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('oyente roto'));
    warn.mockRestore();
  });
});

describe('Código de error: solo enteros de 32 bits', () => {
  it.each([3_000_000_000, 2 ** 31, 1.5, Number.NaN, '131026'])('deliver con el código %s guarda el fallo sin código y no falla', async (codigo) => {
    const { service, send, prisma } = setup();
    send.mockRejectedValue(Object.assign(new Error('rechazado'), { code: codigo }));
    await expect(deliver(service)).resolves.toMatchObject({ status: 'FAILED' });
    const data = prisma.message.update.mock.calls[0]![0].data;
    expect(data.status).toBe('FAILED');
    expect(data).not.toHaveProperty('errorCode');
  });

  it('un código entero dentro del rango se conserva', async () => {
    const { service, send, prisma } = setup();
    send.mockRejectedValue(new ChannelSendError('x', 2 ** 31 - 1));
    await deliver(service);
    expect(prisma.message.update.mock.calls[0]![0].data.errorCode).toBe(2 ** 31 - 1);
  });

  it.each([3_000_000_000, 1.5])('un estado de Meta fallido con el código %s se guarda sin código', async (codigo) => {
    const { service, fila } = setup();
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', codigo);
    expect(fila).toMatchObject({ status: 'FAILED', error: 'motivo', errorCode: null });
  });
});

describe('Estado de Meta que llega antes de que se guarde el externalId', () => {
  it('con un envío en curso de la cuenta (mensaje PENDING sin identificador) lanza un error reconocible para que la cola reintente', async () => {
    const { service, prisma } = setup({}, { sinMensaje: true });
    prisma.message.findFirst.mockResolvedValue({ id: 'm-en-curso' });
    await expect(service.updateStatusByExternalId('acc', 'wamid.nuevo', 'DELIVERED')).rejects.toBeInstanceOf(StatusBeforeMessageError);
    const donde = (prisma.message.findFirst.mock.calls[0]![0] as { where: Record<string, unknown> }).where;
    expect(donde).toMatchObject({ accountId: 'acc', direction: 'OUTBOUND', status: 'PENDING', externalId: null });
    expect(donde.createdAt).toEqual({ gt: expect.any(Date) });
  });

  it('la ventana de «envío en curso» es exactamente ahora menos 2 minutos', async () => {
    // Solo se congela la fecha: el doble cede el turno con setImmediate, que debe seguir real.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-05T15:00:00.000Z'));
      const { service, prisma } = setup({}, { sinMensaje: true });
      await service.updateStatusByExternalId('acc', 'wamid.nuevo', 'DELIVERED');
      const donde = (prisma.message.findFirst.mock.calls[0]![0] as { where: { createdAt: { gt: Date } } }).where;
      expect(donde.createdAt).toEqual({ gt: new Date('2026-12-05T14:58:00.000Z') });
    } finally {
      vi.useRealTimers();
    }
  });

  it('sin ningún envío en curso (un identificador de otro sistema) se descarta en silencio y no se reintenta', async () => {
    const { service, emitter } = setup({}, { sinMensaje: true });
    await expect(service.updateStatusByExternalId('acc', 'wamid.ajeno', 'DELIVERED')).resolves.toBeUndefined();
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('un mensaje que existe pero en un estado posterior no se reintenta (no es «llegó antes»)', async () => {
    const { service, prisma } = setup({ ...difusion, status: 'READ' });
    await expect(service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED')).resolves.toBeUndefined();
    expect(prisma.message.findFirst).not.toHaveBeenCalled();
  });
});
