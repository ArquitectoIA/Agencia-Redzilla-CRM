import { InboundProcessor } from './inbound.processor.js';
import { StatusBeforeMessageError } from './inbox.types.js';

const trabajo = (extra: Record<string, unknown> = {}) =>
  ({ data: { kind: 'status', status: { accountId: 'acc', externalMessageId: 'wamid.1', status: 'DELIVERED' } }, attemptsMade: 0, opts: { attempts: 5 }, ...extra }) as never;

describe('InboundProcessor: estados', () => {
  it('pasa el código de error del estado al inbox', async () => {
    const inbox = { updateStatusByExternalId: vi.fn().mockResolvedValue(undefined) };
    const processor = new InboundProcessor({} as never, inbox as never);
    await processor.process({ data: { kind: 'status', status: { accountId: 'acc', externalMessageId: 'wamid.1', status: 'FAILED', error: 'x', errorCode: 131026 } } } as never);
    expect(inbox.updateStatusByExternalId).toHaveBeenCalledWith('acc', 'wamid.1', 'FAILED', 'x', 131026);
  });

  describe('un estado que llegó antes de que se guardara el identificador del mensaje', () => {
    const procesador = () => new InboundProcessor({} as never, { updateStatusByExternalId: vi.fn().mockRejectedValue(new StatusBeforeMessageError()) } as never);

    it('mientras queden intentos, el error sube para que la cola reintente con su espera', async () => {
      await expect(procesador().process(trabajo({ attemptsMade: 0 }))).rejects.toBeInstanceOf(StatusBeforeMessageError);
      await expect(procesador().process(trabajo({ attemptsMade: 3 }))).rejects.toBeInstanceOf(StatusBeforeMessageError);
    });

    it('en el último intento se descarta en silencio (sin reintentos eternos ni trabajo fallido)', async () => {
      await expect(procesador().process(trabajo({ attemptsMade: 4 }))).resolves.toBeUndefined();
    });

    it('sin tope de intentos configurado (un solo intento) se descarta en silencio', async () => {
      await expect(procesador().process(trabajo({ attemptsMade: 0, opts: {} }))).resolves.toBeUndefined();
    });
  });

  it('cualquier otro error del inbox sigue subiendo siempre', async () => {
    const inbox = { updateStatusByExternalId: vi.fn().mockRejectedValue(new Error('base caída')) };
    await expect(new InboundProcessor({} as never, inbox as never).process(trabajo({ attemptsMade: 4 }))).rejects.toThrow('base caída');
  });
});
