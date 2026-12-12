import { RealtimeGateway, USUARIO_DESCONECTADO } from './realtime.gateway.js';
import { CallsService } from '../../modules/calls/calls.service.js';

/** El cierre de un socket debe avisar dentro del servidor, y las llamadas deben estar escuchando ese aviso (AC3). */
function gateway(sockets: unknown[] = []) {
  const emitter = { emit: vi.fn() };
  const prisma = { membership: { update: vi.fn(async () => undefined) } };
  const realtime = { toAccount: vi.fn() };
  const g = new RealtimeGateway({} as never, prisma as never, realtime as never, emitter as never);
  const client = { data: { userId: 'u1', accountId: 'a1' }, nsp: { in: () => ({ fetchSockets: async () => sockets }) } };
  return { g, emitter, client };
}

describe('Desconexión del socket', () => {
  it('avisa quién se fue y de qué cuenta, aunque la persona tenga otros sockets abiertos', async () => {
    const abierto = gateway([{}]);
    await abierto.g.handleDisconnect(abierto.client as never);
    expect(abierto.emitter.emit).toHaveBeenCalledWith(USUARIO_DESCONECTADO, { accountId: 'a1', userId: 'u1' });
    const cerrado = gateway([]);
    await cerrado.g.handleDisconnect(cerrado.client as never);
    expect(cerrado.emitter.emit).toHaveBeenCalledWith(USUARIO_DESCONECTADO, { accountId: 'a1', userId: 'u1' });
  });

  it('un socket sin sesión no avisa de nada', async () => {
    const { g, emitter } = gateway();
    await g.handleDisconnect({ data: {} } as never);
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('las llamadas escuchan ese aviso y barren cada 15 minutos', () => {
    expect(Reflect.getMetadata('EVENT_LISTENER_METADATA', CallsService.prototype.alDesconectarse)).toBeDefined();
    expect(Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', CallsService.prototype.barrerColgadas)).toMatchObject({ cronTime: '*/15 * * * *' });
  });
});
