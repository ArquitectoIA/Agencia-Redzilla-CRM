import { InboxService } from './inbox.service.js';

/**
 * Cuando WhatsApp avisa que un mensaje fue entregado o leído, el aviso en vivo lleva el mensaje completo: con su archivo
 * (audio, imagen, documento) y con el nombre de quien lo escribió. Sin eso la pantalla pierde el archivo en cuanto llegan los ticks.
 */
const adjunto = { id: 'a1', kind: 'AUDIO', mimeType: 'audio/ogg', fileName: 'nota-de-voz.ogg' };

function setup(estadoActual = 'SENT') {
  const mensaje: Record<string, unknown> = { id: 'm1', accountId: 'acc', conversationId: 'c1', status: estadoActual, senderUserId: 'u1', senderType: 'USER', type: 'AUDIO', externalId: 'wamid.1' };
  const prisma = {
    message: {
      // La escritura es condicional por los estados previos permitidos; el mensaje completo se lee después.
      updateMany: vi.fn().mockImplementation((args: { data: object; where: { status: { in: string[] } } }) => {
        if (!args.where.status.in.includes(mensaje.status as string)) return Promise.resolve({ count: 0 });
        Object.assign(mensaje, args.data);
        return Promise.resolve({ count: 1 });
      }),
      findUnique: vi.fn().mockImplementation((args: { include?: { attachment?: unknown } }) => Promise.resolve({ ...mensaje, ...(args.include?.attachment ? { attachment: adjunto } : {}) })),
    },
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'u1', name: 'Laura Martínez' }]) },
  };
  const realtime = { toAccount: vi.fn() };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, realtime });
  return { service, prisma, realtime };
}

describe('InboxService.updateStatusByExternalId: el aviso en vivo trae el mensaje completo', () => {
  it('lleva el archivo y el nombre de quien lo escribió', async () => {
    const { service, realtime } = setup('SENT');
    await service.updateStatusByExternalId('acc', 'wamid.1', 'READ');
    expect(realtime.toAccount).toHaveBeenCalledTimes(1);
    const [cuenta, evento, enviado] = realtime.toAccount.mock.calls[0]!;
    expect(cuenta).toBe('acc');
    expect(evento).toBe('message.updated');
    expect(enviado).toMatchObject({ id: 'm1', status: 'READ', attachment: adjunto, senderName: 'Laura Martínez' });
  });

  it('pide el archivo solo con los campos visibles, nunca la ruta del disco', async () => {
    const { service, prisma } = setup('SENT');
    await service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED');
    const args = prisma.message.findUnique.mock.calls.at(-1)![0];
    expect(args.include).toEqual({ attachment: { select: { id: true, kind: true, mimeType: true, fileName: true } } });
  });

  it('un estado viejo no vuelve atrás ni manda aviso', async () => {
    const { service, prisma, realtime } = setup('READ');
    await service.updateStatusByExternalId('acc', 'wamid.1', 'DELIVERED');
    expect(await prisma.message.findUnique({})).toMatchObject({ status: 'READ' });
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });
});
