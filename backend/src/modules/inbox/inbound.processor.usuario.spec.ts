import { InboundProcessor } from './inbound.processor.js';

const trabajo = (from: Record<string, unknown>) =>
  ({ data: { kind: 'message', message: { accountId: 'acc', channelId: 'ch', type: 'TEXT', timestamp: '1', from: { identifiers: [{ type: 'PHONE', value: '573001234567' }], ...from } } } }) as never;

function montar(recordUsername: ReturnType<typeof vi.fn>) {
  const identity = { resolvePerson: vi.fn().mockResolvedValue({ personId: 'p1', created: false }), recordUsername };
  const inbox = { ingestInbound: vi.fn().mockResolvedValue(null) };
  return { identity, inbox, processor: new InboundProcessor(identity as never, inbox as never) };
}

describe('InboundProcessor: usuario de WhatsApp', () => {
  it('lo anota DESPUÉS de reconocer a la persona y no lo usa para reconocerla', async () => {
    const { identity, inbox, processor } = montar(vi.fn().mockResolvedValue(true));
    await processor.process(trabajo({ username: 'ana.gomez' }));
    expect(identity.resolvePerson.mock.calls[0]![1]).toEqual([{ type: 'PHONE', value: '573001234567' }]);
    expect(identity.recordUsername).toHaveBeenCalledWith('acc', 'p1', 'ana.gomez');
    expect(inbox.ingestInbound).toHaveBeenCalledTimes(1);
  });

  it('sin usuario no se anota nada', async () => {
    const { identity, processor } = montar(vi.fn());
    await processor.process(trabajo({}));
    expect(identity.recordUsername).not.toHaveBeenCalled();
  });

  it('si no se puede anotar el usuario, el mensaje entra igual', async () => {
    const { inbox, processor } = montar(vi.fn().mockRejectedValue(new Error('base caída')));
    await expect(processor.process(trabajo({ username: 'ana.gomez' }))).resolves.toBeUndefined();
    expect(inbox.ingestInbound).toHaveBeenCalledTimes(1);
  });
});
