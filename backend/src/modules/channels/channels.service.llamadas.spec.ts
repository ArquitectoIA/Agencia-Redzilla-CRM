import { ChannelsService } from './channels.service.js';

/** Acciones sobre una llamada por el canal (plan llamadas-fase-1-entrantes). */
function setup(settings: Record<string, unknown> = {}) {
  const adapter = {
    type: 'WHATSAPP',
    responderLlamada: vi.fn().mockResolvedValue(undefined),
    confirmarLlamada: vi.fn().mockResolvedValue(undefined),
    rechazarLlamada: vi.fn().mockResolvedValue(undefined),
    terminarLlamada: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ChannelsService({} as never, {} as never, {} as never, [adapter as never]);
  const channel = { id: 'ch1', type: 'WHATSAPP', externalId: '123', settings } as never;
  return { service, adapter, channel };
}

describe('ChannelsService: acciones de llamada', () => {
  it('cada acción se manda al adaptador de WhatsApp con el id de la llamada', async () => {
    const { service, adapter, channel } = setup();
    await service.accionDeLlamada(channel, 'pre_accept', 'wacid.A1', 'v=0');
    await service.accionDeLlamada(channel, 'accept', 'wacid.A1', 'v=0');
    await service.accionDeLlamada(channel, 'reject', 'wacid.A1');
    await service.accionDeLlamada(channel, 'terminate', 'wacid.A1');
    expect(adapter.responderLlamada).toHaveBeenCalledWith(channel, 'wacid.A1', 'v=0');
    expect(adapter.confirmarLlamada).toHaveBeenCalledWith(channel, 'wacid.A1', 'v=0');
    expect(adapter.rechazarLlamada).toHaveBeenCalledWith(channel, 'wacid.A1');
    expect(adapter.terminarLlamada).toHaveBeenCalledWith(channel, 'wacid.A1');
  });

  it('un canal de pruebas no habla con Meta', async () => {
    const { service, adapter, channel } = setup({ simulated: true });
    await service.accionDeLlamada(channel, 'accept', 'wacid.A1', 'v=0');
    expect(adapter.confirmarLlamada).not.toHaveBeenCalled();
  });

  it('un canal que no es de WhatsApp no atiende llamadas', async () => {
    const { service } = setup();
    await expect(service.accionDeLlamada({ id: 'c', type: 'TELEGRAM', settings: {} } as never, 'reject', 'x')).rejects.toThrow();
  });
});
