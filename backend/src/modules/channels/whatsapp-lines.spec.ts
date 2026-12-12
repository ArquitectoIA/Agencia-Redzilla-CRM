import { ChannelsService } from './channels.service.js';
import { whatsappMode } from './whatsapp-mode.js';

describe('whatsappMode', () => {
  it('solo la coexistencia marcada es coexistencia; lo demás es API', () => {
    expect(whatsappMode({ mode: 'COEXISTENCE' })).toBe('COEXISTENCE');
    expect(whatsappMode({ mode: 'API' })).toBe('API');
    expect(whatsappMode(null)).toBe('API');
  });
});

describe('ChannelsService.whatsappLines', () => {
  const crear = (rows: unknown[]) => {
    const findMany = vi.fn().mockResolvedValue(rows);
    const service = new ChannelsService({ channelConnection: { findMany } } as never, {} as never, {} as never, []);
    return { service, findMany };
  };

  it('sin cuentas no consulta nada', async () => {
    const { service, findMany } = crear([]);
    expect((await service.whatsappLines([])).size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('una sola consulta trae el primer número conectado y los tipos de conexión de cada cuenta', async () => {
    const { service, findMany } = crear([
      { accountId: 'a1', status: 'DISCONNECTED', displayIdentifier: '+57 300 000 0009', settings: null },
      { accountId: 'a1', status: 'CONNECTED', displayIdentifier: '+57 300 000 0001', settings: { mode: 'COEXISTENCE' } },
      { accountId: 'a1', status: 'CONNECTED', displayIdentifier: '+57 300 000 0002', settings: null },
      { accountId: 'a2', status: 'CONNECTED', displayIdentifier: null, settings: null },
    ]);
    const lineas = await service.whatsappLines(['a1', 'a2', 'a3']);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0]![0].where).toEqual({ accountId: { in: ['a1', 'a2', 'a3'] }, type: 'WHATSAPP' });
    expect(lineas.get('a1')).toEqual({ phone: '+57 300 000 0001', modes: ['API', 'COEXISTENCE'] });
    expect(lineas.get('a2')).toEqual({ phone: null, modes: ['API'] });
    expect(lineas.has('a3')).toBe(false);
  });
});
