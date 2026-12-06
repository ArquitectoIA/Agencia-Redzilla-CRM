import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { MAX_SAVED_PLACES, SavedPlacesService } from './saved-places.service.js';

/**
 * Los lugares guardados son de toda la cuenta («Oficina», «Sucursal»): un nombre y unas coordenadas que el equipo manda
 * como ubicación. Cada cuenta ve solo los suyos.
 */
function setup(f: { existing?: Record<string, unknown>[]; count?: number; createError?: unknown; deleted?: number } = {}) {
  const create = vi.fn(async (args: Record<string, any>) => {
    if (f.createError) throw f.createError;
    return { id: 'p1', ...args.data };
  });
  const txCount = vi.fn(async (_a: Record<string, unknown>) => f.count ?? 0);
  // Contar y crear solo valen dentro de la transacción (bajo el candado): fuera de ella, el falso falla a propósito.
  const fueraDeLaTx = () => {
    throw new Error('se usó la base fuera de la transacción');
  };
  const prisma = {
    savedPlace: {
      findMany: vi.fn(async (_a: Record<string, unknown>) => f.existing ?? []),
      count: fueraDeLaTx,
      create: fueraDeLaTx,
      deleteMany: vi.fn(async (_a: Record<string, unknown>) => ({ count: f.deleted ?? 1 })),
    },
  };
  const lock = vi.fn(async (..._a: unknown[]) => 1);
  const tx = { savedPlace: { count: txCount, create }, $executeRaw: lock };
  (prisma as Record<string, unknown>).$transaction = vi.fn(async (fn: (t: unknown) => unknown) => fn(tx));
  const service = new SavedPlacesService(prisma as never);
  const as = <T>(fn: () => Promise<T>, accountId = 'acc-1') => TenantContext.run({ userId: 'u1', accountId, role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, prisma, as, create, lock, txCount };
}

describe('Lugares guardados: listar', () => {
  it('lista solo los de la cuenta, por nombre', async () => {
    const { service, prisma, as } = setup({ existing: [{ id: 'p1', name: 'Oficina' }] });
    expect(await as(() => Promise.resolve(service.list()))).toEqual([{ id: 'p1', name: 'Oficina' }]);
    expect(prisma.savedPlace.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1' }, orderBy: { name: 'asc' }, select: { id: true, name: true, latitude: true, longitude: true, address: true } });
  });

  it('otra cuenta pregunta por la suya, no por la de la primera', async () => {
    const { service, prisma, as } = setup();
    await as(() => Promise.resolve(service.list()), 'acc-2');
    expect(prisma.savedPlace.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc-2' } }));
  });
});

describe('Lugares guardados: guardar', () => {
  it('guarda con el nombre sin espacios de más y la dirección opcional', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('  Oficina  ', 4.6533, -74.0836, ' Calle 1 # 2-3 '));
    expect(create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', name: 'Oficina', latitude: 4.6533, longitude: -74.0836, address: 'Calle 1 # 2-3' } });
  });

  it('sin dirección o con la dirección en blanco no se guarda dirección', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('Oficina', 0, 0, '   '));
    expect(create.mock.calls[0]![0].data.address).toBeNull();
    await as(() => service.create('Bodega', 1, 1));
    expect(create.mock.calls[1]![0].data.address).toBeNull();
  });

  it('las coordenadas en cero valen', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('Cero', 0, 0));
    expect(create.mock.calls[0]![0].data).toMatchObject({ latitude: 0, longitude: 0 });
  });

  it('rechaza un nombre vacío o de solo espacios', async () => {
    const { service, as, create } = setup();
    await expect(as(() => service.create('   ', 1, 1))).rejects.toThrow(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('acepta un nombre de 60 letras y rechaza uno de 61', async () => {
    const { service, as } = setup();
    await expect(as(() => service.create('a'.repeat(60), 1, 1))).resolves.toBeDefined();
    await expect(as(() => service.create('a'.repeat(61), 1, 1))).rejects.toThrow(BadRequestException);
  });

  it('rechaza una dirección de más de 500 letras', async () => {
    const { service, as } = setup();
    await expect(as(() => service.create('Oficina', 1, 1, 'a'.repeat(501)))).rejects.toThrow(BadRequestException);
  });

  it('rechaza coordenadas fuera del mapa o que no son números', async () => {
    const { service, as, create } = setup();
    for (const [lat, lng] of [[91, 0], [-91, 0], [0, 181], [0, -181], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY]] as const) {
      await expect(as(() => service.create('X', lat, lng)), `${lat}, ${lng}`).rejects.toThrow(BadRequestException);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it('los extremos del mapa valen', async () => {
    const { service, as } = setup();
    await expect(as(() => service.create('Polo', 90, 180))).resolves.toBeDefined();
    await expect(as(() => service.create('Otro polo', -90, -180))).resolves.toBeDefined();
  });

  it('un nombre repetido en la cuenta avisa con un conflicto claro', async () => {
    const { service, as } = setup({ createError: { code: 'P2002' } });
    await expect(as(() => service.create('Oficina', 1, 1))).rejects.toThrow(ConflictException);
  });

  it('con 30 lugares ya no deja guardar otro', async () => {
    const { service, as, create } = setup({ count: MAX_SAVED_PLACES });
    await expect(as(() => service.create('Uno más', 1, 1))).rejects.toThrow(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('con 29 sí deja guardar el número 30', async () => {
    const { service, as } = setup({ count: MAX_SAVED_PLACES - 1 });
    await expect(as(() => service.create('El treinta', 1, 1))).resolves.toBeDefined();
  });

  it('cuenta y crea bajo un candado de la cuenta, para que dos altas a la vez no pasen del tope', async () => {
    const { service, as, lock, txCount } = setup();
    await as(() => service.create('Oficina', 1, 1));
    expect(lock).toHaveBeenCalledTimes(1);
    expect(txCount).toHaveBeenCalledWith({ where: { accountId: 'acc-1' } });
  });

  it('el candado se toma antes de contar y de crear: si no, dos altas a la vez pasarían del tope', async () => {
    const { service, as, lock, txCount, create } = setup();
    await as(() => service.create('Oficina', 1, 1));
    expect(lock.mock.invocationCallOrder[0]!).toBeLessThan(txCount.mock.invocationCallOrder[0]!);
    expect(txCount.mock.invocationCallOrder[0]!).toBeLessThan(create.mock.invocationCallOrder[0]!);
  });

  it('el candado es de la cuenta: otra cuenta no espera a esta', async () => {
    const a = setup();
    const b = setup();
    await a.as(() => a.service.create('X', 1, 1), 'acc-1');
    await b.as(() => b.service.create('X', 1, 1), 'acc-2');
    expect(JSON.stringify(a.lock.mock.calls[0])).toContain('saved-places:acc-1');
    expect(JSON.stringify(b.lock.mock.calls[0])).toContain('saved-places:acc-2');
  });
});

describe('Lugares guardados: borrar', () => {
  it('borra solo lo de su cuenta', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.remove('p1'));
    expect(prisma.savedPlace.deleteMany).toHaveBeenCalledWith({ where: { id: 'p1', accountId: 'acc-1' } });
  });

  it('borrar un lugar que no existe, o de otra cuenta, responde «no encontrado»', async () => {
    const { service, as } = setup({ deleted: 0 });
    await expect(as(() => service.remove('de-otra-cuenta'))).rejects.toThrow(NotFoundException);
  });
});
