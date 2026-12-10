import { BadRequestException, ConflictException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { SYSTEM_TAGS } from './system-tags.js';
import { TagsService } from './tags.service.js';

/** Etiquetas «del sistema»: nacen con cada cuenta, se pueden renombrar y recolorar, no borrar, y se restauran. */
function setup(f: { systemKey?: string | null; nombreOcupado?: boolean } = {}) {
  const tag = { id: 't1', accountId: 'acc-1', name: 'Otro nombre', color: '#000000', category: 'sistema', systemKey: f.systemKey ?? null };
  const findFirst = vi.fn(async () => tag);
  const count = vi.fn(async (args: { where: Record<string, unknown> }) => (args.where.NOT && f.nombreOcupado ? 1 : 0));
  const update = vi.fn(async (args: Record<string, any>) => ({ ...tag, ...args.data }));
  const del = vi.fn(async () => ({}));
  const service = new TagsService({ tag: { findFirst, count, update, delete: del } } as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, as, update, del, count, findFirst };
}

describe('Etiquetas del sistema: catálogo de fábrica', () => {
  it('son cinco, con clave, nombre en español y color propios', () => {
    expect(SYSTEM_TAGS.map((t) => [t.key, t.name, t.color])).toEqual([
      ['QUIERE_COMPRAR', 'Quiere comprar', '#16a34a'],
      ['PIDE_PRECIO', 'Pide precio', '#f59e0b'],
      ['TIENE_DUDA', 'Tiene una duda', '#3b82f6'],
      ['RECLAMO', 'Reclamo o queja', '#dc2626'],
      ['URGENTE', 'Urgente', '#ea580c'],
    ]);
  });
});

describe('Etiquetas del sistema: borrar', () => {
  it('no se pueden borrar y lo dice con un mensaje claro', async () => {
    const { service, as, del } = setup({ systemKey: 'URGENTE' });
    await expect(as(() => service.remove('t1'))).rejects.toThrow('Las etiquetas del sistema no se pueden borrar');
    await expect(as(() => service.remove('t1'))).rejects.toBeInstanceOf(ConflictException);
    expect(del).not.toHaveBeenCalled();
  });
});

describe('Etiquetas del sistema: editar', () => {
  it('deja cambiar nombre y color, pero no la categoría', async () => {
    const { service, as, update } = setup({ systemKey: 'URGENTE' });
    await as(() => service.update('t1', { name: 'Muy urgente', color: '#ef4444', category: 'otra' }));
    expect(update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { name: 'Muy urgente', color: '#ef4444' } });
  });

  it('no deja renombrarla con el nombre de otra etiqueta', async () => {
    const { service, as, update } = setup({ systemKey: 'URGENTE', nombreOcupado: true });
    await expect(as(() => service.update('t1', { name: 'Interesado' }))).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('Etiquetas del sistema: restaurar el nombre de fábrica', () => {
  it('vuelve al nombre original, comprobando el nombre solo dentro de la cuenta', async () => {
    const { service, as, update, count } = setup({ systemKey: 'URGENTE' });
    await as(() => service.restore('t1'));
    expect(count).toHaveBeenCalledWith({ where: { accountId: 'acc-1', name: 'Urgente', NOT: { id: 't1' } } });
    expect(update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { name: 'Urgente' } });
  });

  it('avisa si otra etiqueta ya usa ese nombre', async () => {
    const { service, as, update } = setup({ systemKey: 'URGENTE', nombreOcupado: true });
    await expect(as(() => service.restore('t1'))).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('una etiqueta normal no se restaura', async () => {
    const { service, as, update } = setup({ systemKey: null });
    await expect(as(() => service.restore('t1'))).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('Etiquetas del sistema: solo las de mi cuenta', () => {
  it('restaurar, editar y borrar buscan la etiqueta dentro de la cuenta de quien lo pide', async () => {
    const { service, as, findFirst } = setup({ systemKey: 'URGENTE' });
    await as(() => service.restore('t1'));
    await as(() => service.update('t1', { name: 'Otra' } as never));
    await as(() => service.remove('t1')).catch(() => undefined);
    expect(findFirst).toHaveBeenCalledTimes(3);
    for (const [args] of findFirst.mock.calls as unknown as [{ where: unknown }][]) expect(args.where).toEqual({ id: 't1', accountId: 'acc-1' });
  });
});
