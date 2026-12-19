import { describe, expect, it, vi } from 'vitest';
import { InboundProcessor } from './inbound.processor.js';

const trabajo = (body: string) => ({ data: { kind: 'message', message: { accountId: 'acc', channelId: 'ch', type: 'TEXT', body, timestamp: '2026-12-19T10:00:00.000Z', from: { identifiers: [{ type: 'PHONE', value: '573001234567' }] } } } }) as never;

function montar(esPrueba: boolean) {
  const identity = { resolvePerson: vi.fn().mockResolvedValue({ personId: 'p1', created: true }), recordUsername: vi.fn() };
  const inbox = { ingestInbound: vi.fn().mockResolvedValue(null) };
  const channels = { confirmarMensajeDePrueba: vi.fn().mockResolvedValue(esPrueba) };
  return { identity, inbox, channels, processor: new InboundProcessor(identity as never, inbox as never, channels as never) };
}

/** B3 · El «hola» de «Probar mi número» queda en silencio. */
describe('InboundProcessor: mensaje de prueba de recepción', () => {
  it('lo descarta antes de reconocer a la persona: no hay contacto, chat, venta, IA ni flujos', async () => {
    const { identity, inbox, channels, processor } = montar(true);
    await processor.process(trabajo('hola 4821'));
    expect(channels.confirmarMensajeDePrueba).toHaveBeenCalledTimes(1);
    expect(identity.resolvePerson).not.toHaveBeenCalled();
    expect(inbox.ingestInbound).not.toHaveBeenCalled();
  });

  it('un mensaje común sigue su camino de siempre', async () => {
    const { identity, inbox, processor } = montar(false);
    await processor.process(trabajo('hola, quiero precios'));
    expect(identity.resolvePerson).toHaveBeenCalledTimes(1);
    expect(inbox.ingestInbound).toHaveBeenCalledTimes(1);
  });

  it('si no se puede comprobar la prueba, el trabajo falla y la cola lo reintenta (el mensaje no se pierde)', async () => {
    const { channels, processor } = montar(false);
    channels.confirmarMensajeDePrueba.mockRejectedValue(new Error('base caída'));
    await expect(processor.process(trabajo('hola 4821'))).rejects.toThrow('base caída');
  });
});
