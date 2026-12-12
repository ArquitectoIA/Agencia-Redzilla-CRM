import { CallsProcessor } from './calls.processor.js';

/** El trabajo de la cola de llamadas (revisión de la parte 1: orden de avisos, reintentos y oferta de audio en Redis). */
const connect = { tipo: 'connect', accountId: 'acc-1', channelId: 'ch-1', callId: 'wacid.A1', from: { identifiers: [{ type: 'PHONE', value: '573001112233' }] }, timestamp: '2026-12-12T10:00:00Z', sdpOffer: 'v=0 oferta secreta' };
const terminate = { tipo: 'terminate', accountId: 'acc-1', channelId: 'ch-1', callId: 'wacid.A1', status: 'COMPLETED' };
const trabajo = (data: unknown, attemptsMade = 0, attempts = 5) => ({ data, attemptsMade, opts: { attempts }, updateData: vi.fn(async () => undefined) });

function montar(conocida = true) {
  const calls = {
    registrarEntrante: vi.fn(async (..._a: unknown[]) => ({ id: 'call1', status: 'RINGING', conversationId: 'conv-1' })),
    cerrarPorAviso: vi.fn(async (..._a: unknown[]) => conocida),
    vence: vi.fn(async (..._a: unknown[]) => undefined),
  };
  return { calls, processor: new CallsProcessor(calls as never) };
}

describe('CallsProcessor', () => {
  it('un connect registra la llamada; el primer intento no es reintento', async () => {
    const { calls, processor } = montar();
    await processor.process(trabajo({ event: connect }) as never);
    expect(calls.registrarEntrante).toHaveBeenCalledWith(connect, { reintento: false });
  });

  it('desde el segundo intento sí es reintento', async () => {
    const { calls, processor } = montar();
    await processor.process(trabajo({ event: connect }, 1) as never);
    expect(calls.registrarEntrante).toHaveBeenCalledWith(connect, { reintento: true });
  });

  it('al terminar, la oferta de audio se borra de los datos del trabajo (no queda en Redis)', async () => {
    const { processor } = montar();
    const job = trabajo({ event: connect });
    await processor.process(job as never);
    expect(job.updateData).toHaveBeenCalledOnce();
    const guardado = JSON.stringify((job.updateData.mock.calls[0] as unknown[])[0]);
    expect(guardado).not.toContain('oferta secreta');
    expect(guardado).not.toContain('573001112233');
  });

  it('si el trabajo falla y se va a reintentar, los datos NO se borran (el reintento los necesita)', async () => {
    const { calls, processor } = montar();
    calls.registrarEntrante.mockRejectedValueOnce(new Error('Redis caído'));
    const job = trabajo({ event: connect }, 0);
    await expect(processor.process(job as never)).rejects.toThrow('Redis caído');
    expect(job.updateData).not.toHaveBeenCalled();
  });

  it('si falla en el último intento, los datos se borran igual (ya no se reintenta)', async () => {
    const { calls, processor } = montar();
    calls.registrarEntrante.mockRejectedValueOnce(new Error('Redis caído'));
    const job = trabajo({ event: connect }, 4);
    await expect(processor.process(job as never)).rejects.toThrow('Redis caído');
    expect(job.updateData).toHaveBeenCalledOnce();
  });

  it('un terminate de una llamada que aún no se conoce falla para que la cola lo reintente (puede haber llegado antes que el connect)', async () => {
    const { processor } = montar(false);
    await expect(processor.process(trabajo({ event: terminate }, 0) as never)).rejects.toThrow(/todavía no/i);
  });

  it('en el último intento ya no falla: se da por ignorado', async () => {
    const { processor } = montar(false);
    await expect(processor.process(trabajo({ event: terminate }, 4) as never)).resolves.toBeUndefined();
  });

  it('un terminate de una llamada conocida se cierra sin error', async () => {
    const { calls, processor } = montar(true);
    await processor.process(trabajo({ event: terminate }) as never);
    expect(calls.cerrarPorAviso).toHaveBeenCalledWith(terminate);
  });

  it('el cierre por tiempo pasa su fase al servicio', async () => {
    const { calls, processor } = montar();
    await processor.process(trabajo({ vence: { accountId: 'acc-1', callId: 'call1', fase: 'contestando' } }) as never);
    expect(calls.vence).toHaveBeenCalledWith('acc-1', 'call1', 'contestando');
  });
});
