import { InboundProcessor } from './inbound.processor.js';

describe('InboundProcessor: estados', () => {
  it('pasa el código de error del estado al inbox', async () => {
    const inbox = { updateStatusByExternalId: vi.fn().mockResolvedValue(undefined) };
    const processor = new InboundProcessor({} as never, inbox as never);
    await processor.process({ data: { kind: 'status', status: { accountId: 'acc', externalMessageId: 'wamid.1', status: 'FAILED', error: 'x', errorCode: 131026 } } } as never);
    expect(inbox.updateStatusByExternalId).toHaveBeenCalledWith('acc', 'wamid.1', 'FAILED', 'x', 131026);
  });
});
