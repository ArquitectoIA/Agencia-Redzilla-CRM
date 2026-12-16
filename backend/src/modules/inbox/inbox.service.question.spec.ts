import { InboxService } from './inbox.service.js';

/** E2: una pregunta con botones solo sale por WhatsApp y con la ventana de 24 h abierta. */
function setup(f: { channel?: string; lastInboundAt?: Date | null; conversation?: boolean; fail?: boolean } = {}) {
  const conversation = { id: 'c1', accountId: 'acc', channelId: 'ch1', channel: { id: 'ch1', type: f.channel ?? 'WHATSAPP' }, person: { name: 'Ana', blockedAt: null, identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null, createdAt: new Date() }] } };
  const send = f.fail ? vi.fn().mockRejectedValue(new Error('Meta rechazó el envío')) : vi.fn().mockResolvedValue({ externalId: 'wamid.1' });
  const prisma = {
    conversation: {
      findFirst: vi.fn().mockResolvedValue(f.conversation === false ? null : { personId: 'p1', channel: { type: f.channel ?? 'WHATSAPP' } }),
      findFirstOrThrow: vi.fn().mockResolvedValue(conversation),
      update: vi.fn().mockResolvedValue(conversation),
    },
    message: {
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
    },
  };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, channels: { adapter: () => ({ recipientIdentifier: ['PHONE'] }), send }, realtime: { toAccount: vi.fn() }, events: { publish: vi.fn() } });
  service.lastInboundOfPerson = vi.fn().mockResolvedValue(f.lastInboundAt === undefined ? new Date() : f.lastInboundAt) as never;
  service.conNombreDeAutor = vi.fn(async (m: unknown[]) => m) as never;
  return { service, send, prisma };
}
const input = { text: '¿Qué te interesa?', buttons: [{ id: 'rz:q:r:q:b1', title: 'Casas' }] };

describe('InboxService.sendQuestionForSystem', () => {
  it('con la ventana abierta envía el texto y los botones y guarda el mensaje como interactivo, con los títulos para mostrarlos', async () => {
    const { service, send, prisma } = setup();
    expect(await service.sendQuestionForSystem('acc', 'c1', input)).toEqual({ sent: true, messageId: 'm1' });
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ type: 'INTERACTIVE', body: '¿Qué te interesa?', buttons: input.buttons }));
    expect(prisma.message.create.mock.calls[0]![0].data).toMatchObject({ type: 'INTERACTIVE', body: '¿Qué te interesa?', payload: { kind: 'question', buttons: ['Casas'] } });
  });

  it('con la ventana cerrada (o sin que la persona haya escrito) no llama a Meta', async () => {
    for (const lastInboundAt of [new Date(Date.now() - 25 * 3_600_000), null]) {
      const { service, send } = setup({ lastInboundAt });
      expect(await service.sendQuestionForSystem('acc', 'c1', input)).toMatchObject({ sent: false, reason: expect.stringContaining('24 h') });
      expect(send).not.toHaveBeenCalled();
    }
  });

  it('en un canal que no es WhatsApp, o con la conversación de otra cuenta, no envía', async () => {
    const otro = setup({ channel: 'INSTAGRAM' });
    expect(await otro.service.sendQuestionForSystem('acc', 'c1', input)).toMatchObject({ sent: false, reason: expect.stringContaining('WhatsApp') });
    const ajena = setup({ conversation: false });
    expect(await ajena.service.sendQuestionForSystem('otra', 'c1', input)).toEqual({ sent: false, reason: 'La conversación no existe' });
    expect(otro.send).not.toHaveBeenCalled();
    expect(ajena.send).not.toHaveBeenCalled();
  });

  it('si Meta lo rechaza, devuelve el motivo y no lo da por enviado', async () => {
    const { service } = setup({ fail: true });
    expect(await service.sendQuestionForSystem('acc', 'c1', input)).toEqual({ sent: false, reason: 'No se pudo entregar: Meta rechazó el envío' });
  });
});
