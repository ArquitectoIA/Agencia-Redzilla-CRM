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
  const prisma = {
    savedView: {
      findMany: vi.fn(async (_a: Record<string, unknown>) => f.existing ?? []),
      count: vi.fn(async (_a: Record<string, unknown>) => f.count ?? 0),
      create,
      deleteMany: vi.fn(async (_a: Record<string, unknown>) => ({ count: 1 })),
    },
  };
  const service = new SavedViewsService(prisma as never);
  const as = <T>(fn: () => Promise<T>, userId = 'u1') => TenantContext.run({ userId, accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { service, prisma, as, create };
}

describe('Limpiar la consulta de una vista', () => {
  it('acepta solo los filtros de la bandeja y descarta el resto', () => {
    expect(cleanViewQuery('vista=vencidas&etiqueta=t1&canal=c1&responsable=u2&q=hola&orden=sla&archivadas=1')).toBe(
      'vista=vencidas&canal=c1&responsable=u2&etiqueta=t1&q=hola&orden=sla&archivadas=1',
    );
    expect(cleanViewQuery('vista=todas&sesion=abc&x=1')).toBe('vista=todas');
  });
  it('acepta un signo «?» inicial y una consulta vacía (la vista por defecto)', () => {
    expect(cleanViewQuery('?etiqueta=t1')).toBe('etiqueta=t1');
    expect(cleanViewQuery('')).toBe('');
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
