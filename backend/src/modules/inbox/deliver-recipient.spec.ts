import { InboxService } from './inbox.service.js';

/** El envío solo usa identificadores vigentes (A6, A7): se comprueba el cableado de `deliver`, no solo `pickRecipient`. */
describe('InboxService.deliver: a quién escribe', () => {
  type Identifier = { type: 'PHONE' | 'BSUID'; value: string; retiredAt: Date | null; createdAt: Date };

  function setup(identifiers: Identifier[]) {
    const send = vi.fn().mockResolvedValue({ externalId: 'wamid.sent' });
    const prisma = {
      conversation: {
        findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { identifiers } }),
        update: vi.fn().mockResolvedValue({}),
      },
      message: {
        create: vi.fn().mockResolvedValue({ id: 'm1' }),
        update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
      },
    };
    const service = Object.create(InboxService.prototype) as InboxService;
    Object.assign(service, {
      prisma,
      channels: { adapter: () => ({ recipientIdentifier: ['PHONE', 'BSUID'] }), send },
      realtime: { toAccount: vi.fn() },
    });
    return { service, send, prisma };
  }
  const deliver = (service: InboxService) => service.deliver('acc', 'c1', { senderType: 'USER', type: 'TEXT', body: 'hola' });
  const old = new Date('2026-01-01');

  it('no escribe a un teléfono retirado y usa el BSUID vigente', async () => {
    const { service, send } = setup([
      { type: 'PHONE', value: '573001112233', retiredAt: new Date(), createdAt: old },
      { type: 'BSUID', value: 'CO.1', retiredAt: null, createdAt: old },
    ]);
    await deliver(service);
    expect(send).toHaveBeenCalledWith(expect.anything(), { recipient: 'CO.1', recipientType: 'BSUID' }, expect.anything());
  });

  it('con el teléfono nuevo vigente y el viejo retirado escribe al nuevo', async () => {
    const { service, send } = setup([
      { type: 'PHONE', value: '573001112233', retiredAt: new Date(), createdAt: old },
      { type: 'PHONE', value: '573009998877', retiredAt: null, createdAt: new Date('2026-06-01') },
    ]);
    await deliver(service);
    expect(send).toHaveBeenCalledWith(expect.anything(), { recipient: '573009998877', recipientType: 'PHONE' }, expect.anything());
  });

  it('si hay dos teléfonos vigentes escribe al más reciente', async () => {
    const { service, send } = setup([
      { type: 'PHONE', value: '573001112233', retiredAt: null, createdAt: old },
      { type: 'PHONE', value: '573009998877', retiredAt: null, createdAt: new Date('2026-06-01') },
    ]);
    await deliver(service);
    expect(send).toHaveBeenCalledWith(expect.anything(), { recipient: '573009998877', recipientType: 'PHONE' }, expect.anything());
  });

  it('si solo hay identificadores retirados no envía y el mensaje queda fallido', async () => {
    const { service, send, prisma } = setup([{ type: 'PHONE', value: '573001112233', retiredAt: new Date(), createdAt: old }]);
    await deliver(service);
    expect(send).not.toHaveBeenCalled();
    expect(prisma.message.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });
});
