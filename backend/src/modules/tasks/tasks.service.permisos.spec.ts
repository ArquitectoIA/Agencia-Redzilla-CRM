import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { TasksService } from './tasks.service.js';

/** Crear y editar seguimientos: contacto y responsable tienen que ser de la cuenta, y el asesor solo toca los suyos. */
function setup({ contacto = true, responsable = true, assigneeId = 'u1' } = {}) {
  const task = { id: 't1', accountId: 'acc', assigneeId, dueAt: new Date('2026-12-20T15:00:00Z') };
  const create = vi.fn(async (a: Record<string, any>) => ({ id: 't2', ...a.data }));
  const update = vi.fn(async (a: Record<string, any>) => ({ ...task, ...a.data }));
  const service = new TasksService(
    { task: { create, update, findFirst: vi.fn(async () => task) } } as never,
    { toAccount: vi.fn() } as never,
    { publish: vi.fn() } as never,
    { findById: vi.fn(async () => (contacto ? { id: 'p1' } : null)) } as never,
    { puedeRecibirTareas: vi.fn(async () => responsable) } as never,
  );
  return { service, create, update };
}
const como = <T>(role: 'OWNER' | 'ADVISOR', fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc', role, isPlatformAdmin: false }, fn);
const nuevo = { title: 'Llamar', dueAt: '2026-12-21T15:00:00Z' };

describe('crear un seguimiento', () => {
  it('rechaza un contacto que no es de la cuenta', async () => {
    const { service, create } = setup({ contacto: false });
    await expect(como('OWNER', () => service.create({ ...nuevo, personId: 'ajeno' }))).rejects.toThrow(NotFoundException);
    expect(create).not.toHaveBeenCalled();
  });

  it('rechaza un responsable que no es del equipo', async () => {
    const { service, create } = setup({ responsable: false });
    await expect(como('OWNER', () => service.create({ ...nuevo, assigneeId: 'ajeno' }))).rejects.toThrow(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('editar un seguimiento', () => {
  it('el asesor no puede cambiar el de otra persona', async () => {
    const { service, update } = setup({ assigneeId: 'otro' });
    await expect(como('ADVISOR', () => service.update('t1', { title: 'x' }))).rejects.toThrow(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it('con fecha nueva el recordatorio vuelve a quedar pendiente de avisar; sin ella no se toca', async () => {
    const { service, update } = setup();
    await como('OWNER', () => service.update('t1', { dueAt: '2026-12-22T15:00:00Z' }));
    expect(update.mock.calls[0]![0].data.remindedAt).toBeNull();
    await como('OWNER', () => service.update('t1', { title: 'Otro texto' }));
    expect(update.mock.calls[1]![0].data.remindedAt).toBeUndefined();
  });
});

describe('privacidad del asesor', () => {
  const lista = () => {
    const findMany = vi.fn(async (_a: Record<string, any>) => []);
    const service = new TasksService({ task: { findMany } } as never, {} as never, {} as never, {} as never, {} as never);
    return { service, findMany };
  };

  it('la agenda del asesor solo trae lo suyo, aunque no marque «solo las mías»', async () => {
    const { service, findMany } = lista();
    await como('ADVISOR', () => service.list({ bucket: 'open', mine: false }));
    expect(findMany.mock.calls[0]![0].where).toEqual({ accountId: 'acc', assigneeId: 'u1', status: 'OPEN' });
  });

  it('el aviso en vivo no lleva el contenido de la tarea, solo su identificador', async () => {
    const toAccount = vi.fn();
    const service = new TasksService(
      { task: { create: vi.fn(async () => ({ id: 't9', title: 'Privado' })) } } as never,
      { toAccount } as never,
      { publish: vi.fn() } as never,
      {} as never,
      {} as never,
    );
    await como('OWNER', () => service.create(nuevo));
    expect(toAccount).toHaveBeenCalledWith('acc', 'task.updated', { id: 't9' });
  });
});
