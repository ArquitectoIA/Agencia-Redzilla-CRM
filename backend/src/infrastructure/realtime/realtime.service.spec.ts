import { RealtimeService } from './realtime.service.js';

/** Quién está conectado en una cuenta y los avisos de llamada (plan llamadas-fase-1-entrantes, T008; revisión: no mezclar cuentas). */
type Socket = { rooms: Set<string>; emit: ReturnType<typeof vi.fn> };
const socket = (...salas: string[]): Socket => ({ rooms: new Set(salas), emit: vi.fn() });

function servidorCon(sockets: Socket[]) {
  const emitSala = vi.fn();
  const server = {
    in: (sala: string) => ({ fetchSockets: async () => sockets.filter((s) => s.rooms.has(sala)) }),
    to: (sala: string) => ({ emit: (...args: unknown[]) => emitSala(sala, ...args) }),
  };
  return { server, emitSala };
}
const servicio = (sockets: Socket[]) => {
  const r = servidorCon(sockets);
  const realtime = new RealtimeService();
  realtime.attach(r.server as never);
  return { realtime, ...r };
};

describe('RealtimeService.estaConectado', () => {
  it('con una pestaña de la persona en esa cuenta, está conectada', async () => {
    const { realtime } = servicio([socket('user:u1', 'account:A'), socket('user:u1', 'account:B')]);
    expect(await realtime.estaConectado('u1', 'A')).toBe(true);
  });

  it('con pestañas solo en otra cuenta no cuenta como conectada en esta', async () => {
    const { realtime } = servicio([socket('user:u1', 'account:B')]);
    expect(await realtime.estaConectado('u1', 'A')).toBe(false);
  });

  it('un socket sin cuenta no cuenta', async () => {
    const { realtime } = servicio([socket('user:u1')]);
    expect(await realtime.estaConectado('u1', 'A')).toBe(false);
  });

  it('sin sockets, de otra persona o sin servidor todavía, no está conectada', async () => {
    expect(await new RealtimeService().estaConectado('u1', 'A')).toBe(false);
    const { realtime } = servicio([socket('user:u2', 'account:A')]);
    expect(await realtime.estaConectado('u1', 'A')).toBe(false);
  });
});

describe('Avisos de llamada', () => {
  it('toUserEnCuenta solo llega a las pestañas de esa persona que están en esa cuenta', async () => {
    const enA = socket('user:u1', 'account:A');
    const enB = socket('user:u1', 'account:B');
    const deOtra = socket('user:u2', 'account:A');
    const { realtime } = servicio([enA, enB, deOtra]);
    await realtime.toUserEnCuenta('u1', 'A', 'call.incoming', { callId: 'c1' });
    expect(enA.emit).toHaveBeenCalledWith('call.incoming', { callId: 'c1' });
    expect(enB.emit).not.toHaveBeenCalled();
    expect(deOtra.emit).not.toHaveBeenCalled();
  });

  it('call.updated va a la sala de la cuenta', () => {
    const { realtime, emitSala } = servicio([]);
    realtime.toAccount('acc-1', 'call.updated', { callId: 'c1', estado: 'ENDED' });
    expect(emitSala).toHaveBeenCalledWith('account:acc-1', 'call.updated', { callId: 'c1', estado: 'ENDED' });
  });
});
