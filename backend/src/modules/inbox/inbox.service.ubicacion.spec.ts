import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** El asesor envía una ubicación: reglas de envío, lo que se guarda y lo que sale por el canal. */
function setupEnvio(opts: { canSend?: boolean; windowOpen?: boolean } = {}) {
  const prisma = { message: { findFirst: vi.fn().mockResolvedValue(null) } };
  const service = new InboxService(prisma as never, { toAccount: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  vi.spyOn(service, 'get').mockResolvedValue({
    send: { canSend: opts.canSend ?? true, reason: opts.canSend === false ? 'CHANNEL_DISCONNECTED' : null },
    window: { isOpen: opts.windowOpen ?? true },
  } as never);
  const deliver = vi.spyOn(service, 'deliver').mockResolvedValue({ id: 'm1', status: 'SENT' } as never);
  // Lo que se hace después de enviar (marcar la respuesta humana) no es de esta prueba: se devuelve el mensaje tal cual.
  (service as unknown as { registrarRespuestaHumana: (c: string, conv: unknown, message: unknown) => Promise<unknown> }).registrarRespuestaHumana = async (_c, _conv, message) => message;
  const run = <T>(fn: () => Promise<T>, role: 'ADVISOR' | 'VIEWER' = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, deliver, run };
}
const lugar = { type: 'LOCATION' as const, latitude: 4.6533, longitude: -74.0836, name: 'Oficina', address: 'Calle 1 # 2-3', clientId: 'cid-12345678' };

describe('sendFromUser: ubicación', () => {
  it('entrega la ubicación por el canal con su nombre y dirección', async () => {
    const { service, deliver, run } = setupEnvio();
    await run(() => service.sendFromUser('c1', lugar));
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0]![2]).toMatchObject({
      senderType: 'USER',
      senderUserId: 'u1',
      type: 'LOCATION',
      location: { latitude: 4.6533, longitude: -74.0836, name: 'Oficina', address: 'Calle 1 # 2-3' },
      clientId: 'cid-12345678',
    });
  });

  it('una ubicación sin nombre ni dirección también se envía (no es «mensaje vacío»)', async () => {
    const { service, deliver, run } = setupEnvio();
    await run(() => service.sendFromUser('c1', { type: 'LOCATION', latitude: 4.6, longitude: -74.1 }));
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it('con la ventana de 24 h cerrada no se envía y se avisa para usar una plantilla', async () => {
    const { service, deliver, run } = setupEnvio({ windowOpen: false });
    await expect(run(() => service.sendFromUser('c1', lugar))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    expect(deliver).not.toHaveBeenCalled();
  });

  it('si el canal no puede enviar, no se envía', async () => {
    const { service, deliver, run } = setupEnvio({ canSend: false });
    await expect(run(() => service.sendFromUser('c1', lugar))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('el observador no puede enviar ubicaciones', async () => {
    const { service, deliver, run } = setupEnvio();
    await expect(run(() => service.sendFromUser('c1', lugar), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('repetir el mismo envío (mismo clientId) devuelve el mensaje que ya existe', async () => {
    const { service, deliver, run } = setupEnvio();
    (service as unknown as { prisma: { message: { findFirst: ReturnType<typeof vi.fn> } } }).prisma.message.findFirst.mockResolvedValue({ id: 'ya' });
    await expect(run(() => service.sendFromUser('c1', lugar))).resolves.toMatchObject({ id: 'ya' });
    expect(deliver).not.toHaveBeenCalled();
  });
});

/** `deliver` de una ubicación: se guarda como las que llegan (lat, lng, nombre, dirección) y sale por el canal. */
function setupDeliver() {
  const send = vi.fn(async (..._a: unknown[]) => ({ externalId: 'wamid.sent' }));
  const prisma = {
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { blockedAt: null, identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null, createdAt: new Date() }] } }),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      create: vi.fn().mockResolvedValue({ id: 'm1' }),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
    },
    messageAttachment: { update: vi.fn().mockResolvedValue({}) },
  };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, channels: { adapter: () => ({ recipientIdentifier: ['PHONE'] }), send }, realtime: { toAccount: vi.fn() } });
  return { service, prisma, send };
}
const entregarUbicacion = (service: InboxService, location: Record<string, unknown>) => service.deliver('acc', 'c1', { senderType: 'USER', type: 'LOCATION', location } as never);

describe('deliver: ubicación', () => {
  it('se guarda con el mismo formato que las ubicaciones que llegan, para que la burbuja la dibuje igual', async () => {
    const { service, prisma } = setupDeliver();
    await entregarUbicacion(service, { latitude: 4.6533, longitude: -74.0836, name: 'Oficina', address: 'Calle 1 # 2-3' });
    const guardado = prisma.message.create.mock.calls[0]![0].data;
    expect(guardado.type).toBe('LOCATION');
    expect(guardado.payload).toEqual({ lat: 4.6533, lng: -74.0836, name: 'Oficina', address: 'Calle 1 # 2-3' });
    // Como las que llegan: el texto del mensaje es «nombre · dirección».
    expect(guardado.body).toBe('Oficina · Calle 1 # 2-3');
  });

  it('sin nombre ni dirección se guardan solo las coordenadas y el mensaje no lleva texto', async () => {
    const { service, prisma } = setupDeliver();
    await entregarUbicacion(service, { latitude: 0, longitude: 0 });
    const guardado = prisma.message.create.mock.calls[0]![0].data;
    expect(guardado.payload).toEqual({ lat: 0, lng: 0 });
    expect(guardado.body).toBeUndefined();
  });

  it('sale por el canal con las coordenadas y queda como enviado', async () => {
    const { service, send, prisma } = setupDeliver();
    await entregarUbicacion(service, { latitude: 4.6, longitude: -74.1, name: 'Oficina' });
    expect(send).toHaveBeenCalledWith(expect.anything(), { recipient: '57300', recipientType: 'PHONE' }, expect.objectContaining({ type: 'LOCATION', location: { latitude: 4.6, longitude: -74.1, name: 'Oficina' } }));
    expect(prisma.message.update.mock.calls[0]![0].data).toMatchObject({ status: 'SENT', externalId: 'wamid.sent' });
  });

  it('al canal le llega el texto armado (nombre · dirección), para los que solo reenvían el texto, como el chat web', async () => {
    const { service, send } = setupDeliver();
    await entregarUbicacion(service, { latitude: 4.6, longitude: -74.1, name: 'Oficina', address: 'Calle 1' });
    expect(send.mock.calls[0]![2]).toMatchObject({ body: 'Oficina · Calle 1' });
  });

  it('la lista de conversaciones muestra «Ubicación» como última actividad', async () => {
    const { service, prisma } = setupDeliver();
    await entregarUbicacion(service, { latitude: 4.6, longitude: -74.1 });
    expect(prisma.conversation.update.mock.calls[0]![0].data.lastMessagePreview).toBe('Ubicación');
  });
});
