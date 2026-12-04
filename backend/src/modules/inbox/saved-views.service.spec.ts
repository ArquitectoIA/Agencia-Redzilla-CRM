import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { cleanViewQuery, MAX_SAVED_VIEWS, SavedViewsService } from './saved-views.service.js';

/**
 * Las vistas guardadas son personales: una combinación de filtros de la bandeja (cuenta, equipo, etiqueta, estado) con
 * un nombre. Nadie más las ve ni las borra. Lo que se guarda es la misma cadena de consulta que ya lleva la dirección.
 */
function setup(f: { existing?: Record<string, unknown>[]; count?: number; createError?: unknown } = {}) {
  const create = vi.fn(async (args: Record<string, any>) => {
    if (f.createError) throw f.createError;
    return { id: 'v1', ...args.data };
  });
  const txCount = vi.fn(async (_a: Record<string, unknown>) => f.count ?? 0);
  // Contar y crear solo valen dentro de la transaccion (bajo el candado): fuera de ella, el falso falla a proposito.
  const fueraDeLaTx = () => {
    throw new Error('se usó la base fuera de la transacción');
  };
  const prisma = {
    savedView: {
      findMany: vi.fn(async (_a: Record<string, unknown>) => f.existing ?? []),
      count: fueraDeLaTx,
      create: fueraDeLaTx,
      deleteMany: vi.fn(async (_a: Record<string, unknown>) => ({ count: 1 })),
    },
  };
  // La transaccion de prueba es otro objeto: tiene su propio count y create, y anota que se tomo el candado de la persona.
  const lock = vi.fn(async (..._a: unknown[]) => 1);
  const tx = { savedView: { count: txCount, create }, $executeRaw: lock };
  (prisma as Record<string, unknown>).$transaction = vi.fn(async (fn: (t: unknown) => unknown) => fn(tx));
  const service = new SavedViewsService(prisma as never);
  const as = <T>(fn: () => Promise<T>, userId = 'u1') => TenantContext.run({ userId, accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, as, create, lock, txCount };
}

describe('Limpiar la consulta de una vista', () => {
  it('acepta solo los filtros de la bandeja y descarta el resto', () => {
    expect(cleanViewQuery('vista=vencidas&etiqueta=t1&canal=c1&responsable=u2&q=hola&orden=sla&archivadas=1')).toBe(
      'vista=vencidas&canal=c1&responsable=u2&etiqueta=t1&q=hola&orden=sla&archivadas=1',
    );
    expect(cleanViewQuery('vista=todas&sesion=abc&x=1')).toBe('vista=todas');
  });
  it('conserva también bloqueados y descarta los valores vacíos', () => {
    expect(cleanViewQuery('bloqueados=1&etiqueta=&q=')).toBe('bloqueados=1');
  });
  it('acepta un valor de justo 80 letras y rechaza uno de 81', () => {
    expect(cleanViewQuery(`q=${'a'.repeat(80)}`)).toBe(`q=${'a'.repeat(80)}`);
    expect(() => cleanViewQuery(`q=${'a'.repeat(81)}`)).toThrow(BadRequestException);
  });
  it('acepta un signo «?» inicial y una consulta vacía (la vista por defecto)', () => {
    expect(cleanViewQuery('?etiqueta=t1')).toBe('etiqueta=t1');
    expect(cleanViewQuery('')).toBe('');
  });
  it('«etiqueta» admite hasta 20 ids (ids de 25 letras separadas por coma) y rechaza más', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i).padStart(25, 'x')).join(',');
    expect(cleanViewQuery(`etiqueta=${ids(20)}`)).toBe(`etiqueta=${encodeURIComponent(ids(20))}`);
    expect(() => cleanViewQuery(`etiqueta=${ids(21)}`)).toThrow(BadRequestException);
  });
  it('rechaza valores demasiado largos', () => {
    expect(() => cleanViewQuery(`q=${'a'.repeat(200)}`)).toThrow(BadRequestException);
  });
});

describe('Vistas guardadas (personales)', () => {
  it('lista solo las de esta persona en esta cuenta, en orden de creación', async () => {
    const { service, prisma, as } = setup({ existing: [{ id: 'v1', name: 'Mis VIP', query: 'etiqueta=t1' }] });
    const r = await as(() => service.list());
    expect(r).toHaveLength(1);
    expect(prisma.savedView.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', userId: 'u1' }, orderBy: { createdAt: 'asc' } });
  });

  it('guarda con el nombre limpio y la consulta limpia, a nombre de esta persona', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('  Mis VIP  ', 'etiqueta=t1&sesion=abc'));
    expect(create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', userId: 'u1', name: 'Mis VIP', query: 'etiqueta=t1' } });
  });

  it('el tope se cuenta por persona y dentro de un candado por persona, para que dos peticiones a la vez no lo pasen', async () => {
    const { service, as, lock, txCount, create } = setup({ count: 3 });
    await as(() => service.create('Otra', 'vista=todas'), 'u9');
    expect(txCount).toHaveBeenCalledWith({ where: { accountId: 'acc-1', userId: 'u9' } });
    expect(lock).toHaveBeenCalledTimes(1);
    // El candado va antes de contar y de crear: si no, dos peticiones a la vez leerían el mismo conteo.
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(txCount.mock.invocationCallOrder[0]);
    expect(txCount.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[0]);
    expect(String(lock.mock.calls[0]?.[1])).toContain('saved-views:acc-1:u9');
  });

  it('con una vista menos que el tope todavía guarda', async () => {
    const { service, as, create } = setup({ count: MAX_SAVED_VIEWS - 1 });
    await as(() => service.create('Última', 'vista=todas'));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('un nombre de justo 40 letras sí se guarda', async () => {
    const { service, as, create } = setup();
    await as(() => service.create('a'.repeat(40), 'vista=todas'));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('un nombre de más de 40 letras no se guarda', async () => {
    const { service, as, create } = setup();
    await expect(as(() => service.create('a'.repeat(41), 'vista=todas'))).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('un error distinto de nombre repetido se deja pasar tal cual', async () => {
    const boom = new Error('base caída');
    const { service, as } = setup({ createError: boom });
    await expect(as(() => service.create('Mis VIP', 'vista=todas'))).rejects.toBe(boom);
  });

  it('no deja pasar de un tope de vistas por persona', async () => {
    const { service, as, create } = setup({ count: MAX_SAVED_VIEWS });
    await expect(as(() => service.create('Otra', 'vista=todas'))).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('un nombre repetido es un choque claro, no un error del servidor', async () => {
    const { service, as } = setup({ createError: { code: 'P2002' } });
    await expect(as(() => service.create('Mis VIP', 'vista=todas'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('un nombre vacío no se guarda', async () => {
    const { service, as, create } = setup();
    await expect(as(() => service.create('   ', 'vista=todas'))).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('borra solo si la vista es de esta persona', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.remove('v1'));
    expect(prisma.savedView.deleteMany).toHaveBeenCalledWith({ where: { id: 'v1', accountId: 'acc-1', userId: 'u1' } });
  });

  it('borrar una vista ajena o inexistente da «no encontrada»', async () => {
    const { service, prisma, as } = setup();
    prisma.savedView.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(as(() => service.remove('de-otro'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
