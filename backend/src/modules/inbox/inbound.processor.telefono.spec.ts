import { ForbiddenException } from '@nestjs/common';
import type { PhoneMessage } from '../channels/channel-adapter.js';
import { InboundProcessor } from './inbound.processor.js';

const eco: PhoneMessage = {
  accountId: 'acc',
  channelId: 'ch1',
  externalMessageId: 'wamid.eco',
  contact: { identifiers: [{ type: 'PHONE', value: '573001234567' }], name: 'Ana', username: 'ana' },
  direction: 'OUTBOUND',
  type: 'TEXT',
  body: 'hola',
  timestamp: '2026-12-19T15:00:00.000Z',
  imported: false,
};
const trabajo = (message: PhoneMessage, extra: Record<string, unknown> = {}) => ({ data: { kind: 'phone', message }, attemptsMade: 0, opts: { attempts: 5 }, ...extra }) as never;

function montar(opts: { resolver?: ReturnType<typeof vi.fn>; ingerir?: ReturnType<typeof vi.fn> } = {}) {
  const identity = { resolvePerson: opts.resolver ?? vi.fn().mockResolvedValue({ personId: 'p1', created: true }), recordUsername: vi.fn().mockResolvedValue(undefined) };
  const inbox = { ingestFromPhone: opts.ingerir ?? vi.fn().mockResolvedValue({}) };
  const channels = { anotarHistorial: vi.fn().mockResolvedValue(undefined) };
  return { processor: new InboundProcessor(identity as never, inbox as never, channels as never), identity, inbox, channels };
}

describe('InboundProcessor · mensajes del teléfono', () => {
  it('el eco resuelve a la persona DESTINATARIA, la guarda como saliente y no cuenta como contacto nuevo que escribe', async () => {
    const { processor, identity, inbox } = montar();
    await processor.process(trabajo(eco));
    expect(identity.resolvePerson).toHaveBeenCalledWith('acc', eco.contact.identifiers, expect.objectContaining({ name: 'Ana', source: 'WHATSAPP', conTope: false }));
    expect(inbox.ingestFromPhone).toHaveBeenCalledWith(eco, 'p1', { sinEsperar: false });
  });

  it('anota el @usuario solo para mostrarlo, y si falla el mensaje entra igual', async () => {
    const { processor, identity, inbox } = montar();
    identity.recordUsername.mockRejectedValue(new Error('x'));
    await processor.process(trabajo(eco));
    expect(identity.recordUsername).toHaveBeenCalledWith('acc', 'p1', 'ana');
    expect(inbox.ingestFromPhone).toHaveBeenCalled();
  });

  it('en el último intento ya no espera a que Redzy guarde su envío', async () => {
    const { processor, inbox } = montar();
    await processor.process(trabajo(eco, { attemptsMade: 4 }));
    expect(inbox.ingestFromPhone).toHaveBeenCalledWith(eco, 'p1', { sinEsperar: true });
  });

  it('una edición o un borrado no necesitan a la persona: no se crea ningún contacto', async () => {
    const { processor, identity, inbox } = montar();
    const borrado = { ...eco, revoke: { originalExternalId: 'wamid.x' } };
    await processor.process(trabajo(borrado));
    expect(identity.resolvePerson).not.toHaveBeenCalled();
    expect(inbox.ingestFromPhone).toHaveBeenCalledWith(borrado, '', { sinEsperar: false });
  });

  it('un borrado reintenta mientras su original no esté y se rinde en el último intento', async () => {
    const { processor, inbox } = montar();
    const borrado = { ...eco, revoke: { originalExternalId: 'wamid.x' } };
    await processor.process(trabajo(borrado, { attemptsMade: 4 }));
    expect(inbox.ingestFromPhone).toHaveBeenCalledWith(borrado, '', { sinEsperar: true });
  });

  describe('historial', () => {
    const historial = { ...eco, imported: true, externalMessageId: 'wamid.h1' };

    it('respeta el tope de contactos del plan: solo un contacto nuevo del historial lo revisa', async () => {
      const { processor, identity } = montar();
      await processor.process(trabajo(historial));
      expect(identity.resolvePerson).toHaveBeenCalledWith('acc', historial.contact.identifiers, expect.objectContaining({ conTope: true }));
    });

    it('si el plan no deja más contactos, la persona se salta, se cuenta como omitida y el trabajo no falla', async () => {
      const resolver = vi.fn().mockRejectedValue(new ForbiddenException({ code: 'PLAN_LIMIT', limit: 'contacts' }));
      const { processor, inbox, channels } = montar({ resolver });
      await expect(processor.process(trabajo(historial))).resolves.toBeUndefined();
      expect(inbox.ingestFromPhone).not.toHaveBeenCalled();
      expect(channels.anotarHistorial).toHaveBeenCalledWith({ accountId: 'acc', channelId: 'ch1', tipo: 'omitida' });
    });

    it('cualquier otro error al resolver a la persona sigue subiendo (la cola reintenta)', async () => {
      const resolver = vi.fn().mockRejectedValue(new Error('base caída'));
      const { processor } = montar({ resolver });
      await expect(processor.process(trabajo(historial))).rejects.toThrow('base caída');
    });

    it('un error del eco en el eco en vivo con tope de plan NO se descarta (un mensaje que llega siempre crea su contacto)', async () => {
      const resolver = vi.fn().mockRejectedValue(new ForbiddenException({ code: 'PLAN_LIMIT' }));
      const { processor } = montar({ resolver });
      await expect(processor.process(trabajo(eco))).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  it('un aviso del avance del historial se anota en el canal', async () => {
    const { processor, channels } = montar();
    const aviso = { accountId: 'acc', channelId: 'ch1', tipo: 'avance', progreso: 40 };
    await processor.process({ data: { kind: 'history', aviso }, attemptsMade: 0, opts: {} } as never);
    expect(channels.anotarHistorial).toHaveBeenCalledWith(aviso);
  });
});
