import { InboxService } from './inbox.service.js';

/**
 * El mensaje trae el nombre de quien lo escribió (`senderName`), leído de su usuario y no de la lista del equipo:
 * un administrador de plataforma o de agencia entra a la cuenta sin ser miembro y su nombre tiene que salir igual.
 */
function setup(rows: { id: string; senderType: string; senderUserId: string | null }[], users: { id: string; name: string }[]) {
  const prisma = {
    message: { findMany: vi.fn().mockResolvedValue(rows) },
    user: { findMany: vi.fn().mockResolvedValue(users) },
  };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma });
  service.get = vi.fn().mockResolvedValue({ id: 'c1' }) as never;
  return { service, prisma };
}

describe('InboxService.messages: nombre de quien escribió', () => {
  it('pone el nombre de cada autor, aunque no sea miembro del equipo, y deja null en los demás', async () => {
    const { service, prisma } = setup(
      [
        { id: 'm3', senderType: 'AI', senderUserId: null },
        { id: 'm2', senderType: 'USER', senderUserId: 'u-plataforma' },
        { id: 'm1', senderType: 'CONTACT', senderUserId: null },
        { id: 'm0', senderType: 'USER', senderUserId: 'u-laura' },
        { id: 'mx', senderType: 'USER', senderUserId: 'u-borrado' },
      ],
      [
        { id: 'u-plataforma', name: 'Edwin Plataforma' },
        { id: 'u-laura', name: 'Laura Martínez' },
      ],
    );
    const out = await service.messages('c1');
    const nombres = Object.fromEntries(out.map((m) => [m.id, m.senderName]));
    expect(nombres).toEqual({ mx: null, m0: 'Laura Martínez', m1: null, m2: 'Edwin Plataforma', m3: null });
  });

  it('pide los usuarios una sola vez y solo los que escribieron', async () => {
    const { service, prisma } = setup(
      [
        { id: 'a', senderType: 'USER', senderUserId: 'u1' },
        { id: 'b', senderType: 'USER', senderUserId: 'u1' },
        { id: 'c', senderType: 'USER', senderUserId: 'u2' },
        { id: 'd', senderType: 'CONTACT', senderUserId: null },
      ],
      [],
    );
    await service.messages('c1');
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    const filtro = prisma.user.findMany.mock.calls[0]![0];
    expect([...filtro.where.id.in].sort()).toEqual(['u1', 'u2']);
    expect(filtro.select).toEqual({ id: true, name: true });
  });

  it('si nadie del equipo escribió, no consulta usuarios', async () => {
    const { service, prisma } = setup([{ id: 'a', senderType: 'CONTACT', senderUserId: null }], []);
    const out = await service.messages('c1');
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(out[0]!.senderName).toBeNull();
  });
});
