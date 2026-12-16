import { describe, expect, it, vi } from 'vitest';
import { InboundProcessor } from './inbound.processor.js';

/** A5 · Un mensaje que llega nunca se frena por el tope de contactos: si no, se pierde la conversación. */
describe('InboundProcessor · tope de contactos (A5)', () => {
  it('reconoce a la persona sin pedir el tope de contactos', async () => {
    const identity = { resolvePerson: vi.fn().mockResolvedValue({ personId: 'p1', created: true }), recordUsername: vi.fn() };
    const inbox = { ingestInbound: vi.fn().mockResolvedValue(null) };
    const processor = new InboundProcessor(identity as never, inbox as never);
    const job = { data: { kind: 'message', message: { accountId: 'acc', channelId: 'ch', type: 'TEXT', timestamp: '1', from: { identifiers: [{ type: 'PHONE', value: '573001234567' }] } } } } as never;
    await processor.process(job);
    const perfil = identity.resolvePerson.mock.calls[0]![2] as { conTope?: boolean };
    expect(perfil.conTope).toBeUndefined();
    expect(inbox.ingestInbound).toHaveBeenCalledTimes(1);
  });
});
