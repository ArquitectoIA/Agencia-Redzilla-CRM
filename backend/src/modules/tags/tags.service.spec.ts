import { ConflictException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { TagsService } from './tags.service.js';

/** Editar una etiqueta (nombre o color) la cambia para todos los contactos: cada persona apunta a ella por su id. */
function setup(f: { existe?: boolean; nombreRepetido?: boolean } = {}) {
  const count = vi.fn(async (args: { where: Record<string, unknown> }) => {
    if (args.where.NOT) return f.nombreRepetido ? 1 : 0;
    return f.existe === false ? 0 : 1;
  });
  const findFirst = vi.fn(async () => (f.existe === false ? null : { id: 't1', systemKey: null }));
  const update = vi.fn(async (args: Record<string, any>) => ({ id: args.where.id, ...args.data }));
  const del = vi.fn(async () => ({}));
  const prisma = { tag: { findFirst, count, update, delete: del } };
  const service = new TagsService(prisma as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, as, count, update, del };
}

describe('Etiquetas: editar', () => {
  it('cambia nombre y color de la etiqueta por su id', async () => {
    const { service, as, update } = setup();
    await as(() => service.update('t1', { name: 'Cliente VIP', color: '#ef4444' }));
    expect(update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { name: 'Cliente VIP', color: '#ef4444' } });
  });

  it('no deja renombrarla con el nombre de otra etiqueta de la cuenta', async () => {
    const { service, as, update } = setup({ nombreRepetido: true });
    await expect(as(() => service.update('t1', { name: 'Interesado' }))).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('cambiar solo el color no revisa nombres', async () => {
    const { service, as, count } = setup({ nombreRepetido: true });
    await as(() => service.update('t1', { color: '#22c55e' }));
    expect(count).not.toHaveBeenCalled();
  });

  it('una etiqueta de otra cuenta no se encuentra', async () => {
    const { service, as } = setup({ existe: false });
    await expect(as(() => service.update('t1', { color: '#22c55e' }))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Etiquetas: borrar', () => {
  it('borra la etiqueta (sus marcas en los contactos se van en cascada)', async () => {
    const { service, as, del } = setup();
    await as(() => service.remove('t1'));
    expect(del).toHaveBeenCalledWith({ where: { id: 't1' } });
  });
});
