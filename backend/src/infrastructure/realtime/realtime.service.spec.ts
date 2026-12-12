import { RealtimeService } from './realtime.service.js';

/** Quién está conectado y los avisos de llamada (plan llamadas-fase-1-entrantes, T008). */
function servidorCon(socketsPorSala: Record<string, number>) {
  const emit = vi.fn();
  const server = {
    in: (sala: string) => ({ fetchSockets: async () => Array.from({ length: socketsPorSala[sala] ?? 0 }, () => ({})) }),
    to: (sala: string) => ({ emit: (...args: unknown[]) => emit(sala, ...args) }),
  };
  return { server, emit };
}

describe('RealtimeService.estaConectado', () => {
  it('con al menos un socket en la sala de la persona, está conectada', async () => {
    const { server } = servidorCon({ 'user:u1': 2 });
    const realtime = new RealtimeService();
    realtime.attach(server as never);
    expect(await realtime.estaConectado('u1')).toBe(true);
  });

  it('sin sockets, o sin servidor todavía, no está conectada', async () => {
    const realtime = new RealtimeService();
    expect(await realtime.estaConectado('u1')).toBe(false);
    realtime.attach(servidorCon({ 'user:u2': 1 }).server as never);
    expect(await realtime.estaConectado('u1')).toBe(false);
  });
});

describe('Avisos de llamada', () => {
  it('call.incoming va solo a la sala de cada persona y call.updated a la cuenta', () => {
    const { server, emit } = servidorCon({});
    const realtime = new RealtimeService();
    realtime.attach(server as never);
    realtime.toUser('u1', 'call.incoming', { callId: 'c1' });
    realtime.toAccount('acc-1', 'call.updated', { callId: 'c1', estado: 'ENDED' });
    expect(emit).toHaveBeenCalledWith('user:u1', 'call.incoming', { callId: 'c1' });
    expect(emit).toHaveBeenCalledWith('account:acc-1', 'call.updated', { callId: 'c1', estado: 'ENDED' });
  });
});
