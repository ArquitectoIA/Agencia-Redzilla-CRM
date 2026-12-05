import { InboxService } from './inbox.service.js';
import { ChannelSendError } from '../channels/channel-adapter.js';

/**
 * T03 — código de error de Meta y aviso interno `message.status` (solo mensajes de difusión, sin outbox).
 * El aviso se emite dentro de la app con el emisor de eventos; no pasa por `EventsService.publish`.
 */
const difusion = { payload: { broadcast: { id: 'b1', name: 'Promo' } }, clientId: 'bc:r1' };

function setup(mensaje: Record<string, unknown> = {}) {
  const base = { id: 'm1', accountId: 'acc', conversationId: 'c1', status: 'SENT', externalId: 'wamid.1', ...mensaje };
  const prisma = {
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { identifiers: [{ type: 'PHONE', value: '573001112233', retiredAt: null, createdAt: new Date('2026-01-01') }] } }),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      create: vi.fn().mockResolvedValue({ ...base, status: 'PENDING' }),
      findUnique: vi.fn().mockResolvedValue(base),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...base, ...data })),
    },
    user: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const send = vi.fn().mockResolvedValue({ externalId: 'wamid.sent' });
  const emitter = { emit: vi.fn() };
  const events = { publish: vi.fn() };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, {
    prisma,
    emitter,
    events,
    channels: { adapter: () => ({ recipientIdentifier: ['PHONE', 'BSUID'] }), send },
    realtime: { toAccount: vi.fn() },
  });
  return { service, prisma, send, emitter, events };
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
    expect(prisma.message.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'FAILED', error: 'motivo', errorCode: 131026 } }));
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
    const { service, emitter, prisma } = setup({ ...difusion, status: 'FAILED' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(emitter.emit).not.toHaveBeenCalled();
    expect(prisma.message.update).not.toHaveBeenCalled();
  });

  it.each(['DELIVERED', 'READ'])('un FAILED no pisa un mensaje %s', async (actual) => {
    const { service, emitter, prisma } = setup({ ...difusion, status: actual });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('un FAILED sobre un mensaje enviado sí se guarda', async () => {
    const { service, prisma } = setup({ status: 'SENT' });
    await service.updateStatusByExternalId('acc', 'wamid.1', 'FAILED', 'motivo', 131026);
    expect(prisma.message.update).toHaveBeenCalledTimes(1);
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
