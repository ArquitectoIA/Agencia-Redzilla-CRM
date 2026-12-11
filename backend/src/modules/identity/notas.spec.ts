import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IdentityService } from './identity.service.js';

/** Quitar notas de la ficha y dejar escrito en el chat quién lo hizo. */
function setup(role: 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER', note: unknown = { id: 'n1', authorId: 'otro' }, chat: unknown = { id: 'c1' }) {
  const prisma = {
    person: { findFirst: vi.fn(async () => ({ id: 'p1', accountId: 'acc-1' })), count: vi.fn(async () => 1) },
    personNote: { findFirst: vi.fn(async () => note), delete: vi.fn(async () => ({})), create: vi.fn(async (a: Record<string, any>) => a.data), updateMany: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
    conversation: { findFirst: vi.fn(async () => chat) },
    user: { findUnique: vi.fn(async () => ({ name: 'Ana Pérez' })) },
    message: { create: vi.fn(async (_a: Record<string, any>) => ({})) },
  };
  const service = new IdentityService(prisma as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, as, prisma };
}

describe('Quitar notas de la ficha', () => {
  it('quien gestiona el equipo quita cualquier nota y el chat dice quién', async () => {
    const { service, as, prisma } = setup('ADMIN', { id: 'n1', authorId: 'otro', body: 'Prefiere llamadas' });
    await as(() => service.removeNote('p1', 'n1', 'c1'));
    expect(prisma.personNote.delete).toHaveBeenCalledWith({ where: { id: 'n1' } });
    expect(prisma.message.create.mock.calls[0]![0].data).toMatchObject({ type: 'NOTE', body: '📝 Ana Pérez quitó una nota de la ficha:\n«Prefiere llamadas»' });
  });

  it('un asesor quita la suya', async () => {
    const { service, as, prisma } = setup('ADVISOR', { id: 'n1', authorId: 'u1' });
    await as(() => service.removeNote('p1', 'n1'));
    expect(prisma.personNote.delete).toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('un asesor no quita la de otra persona', async () => {
    const { service, as, prisma } = setup('ADVISOR');
    await expect(as(() => service.removeNote('p1', 'n1'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.personNote.delete).not.toHaveBeenCalled();
  });

  it('el observador no quita nada', async () => {
    const { service, as } = setup('VIEWER', { id: 'n1', authorId: 'u1' });
    await expect(as(() => service.removeNote('p1', 'n1'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una nota que no existe o es de otra ficha da error', async () => {
    const { service, as } = setup('ADMIN', null);
    await expect(as(() => service.removeNote('p1', 'x'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un chat que no es de esa persona no recibe el aviso', async () => {
    const { service, as, prisma } = setup('ADMIN', { id: 'n1', authorId: 'u1' }, null);
    await as(() => service.removeNote('p1', 'n1', 'ajeno'));
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('añadir una nota también queda escrito en el chat', async () => {
    const { service, as, prisma } = setup('ADVISOR');
    await as(() => service.addNote('p1', 'Prefiere llamadas', true, 'c1'));
    expect(prisma.message.create.mock.calls[0]![0].data.body).toBe('📝 Ana Pérez añadió una nota en la ficha:\n«Prefiere llamadas»');
  });
});

describe('Eliminar contactos desde Contactos', () => {
  function conBorrado(role: 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER', existentes: string[]) {
    const { service, as, prisma } = setup(role);
    const p = prisma as unknown as Record<string, any>;
    p.person.findMany = vi.fn(async () => existentes.map((id) => ({ id })));
    p.person.deleteMany = vi.fn(async (a: unknown) => a);
    p.identitySuggestion = { deleteMany: vi.fn(async (a: unknown) => a) };
    p.$transaction = vi.fn(async (ops: unknown[]) => Promise.all(ops));
    (service as unknown as { audit: unknown }).audit = { log: vi.fn() };
    return { service, as, p };
  }

  it('borra solo los de esta cuenta, con sus sugerencias de unión, y dice cuántos', async () => {
    const { service, as, p } = conBorrado('ADMIN', ['a', 'b']);
    const r = await as(() => service.removeMany(['a', 'b', 'ajeno']));
    expect(r).toEqual({ deleted: 2 });
    expect(p.person.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', id: { in: ['a', 'b', 'ajeno'] } }, select: { id: true } });
    expect(p.person.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', id: { in: ['a', 'b'] } } });
    expect(p.identitySuggestion.deleteMany).toHaveBeenCalled();
  });

  it('en la auditoría deja la lista de ids en el detalle, no en entityId (una lista larga no cabe en el índice por entidad)', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const { service, as } = conBorrado('ADMIN', ids);
    await as(() => service.removeMany(ids));
    const log = (service as unknown as { audit: { log: ReturnType<typeof vi.fn> } }).audit.log;
    expect(log).toHaveBeenCalledWith('person.deleted', 'Person', undefined, { count: 150, ids, by: expect.any(String) });
  });

  it('si ninguno es de esta cuenta, no borra nada', async () => {
    const { service, as, p } = conBorrado('ADMIN', []);
    expect(await as(() => service.removeMany(['ajeno']))).toEqual({ deleted: 0 });
    expect(p.person.deleteMany).not.toHaveBeenCalled();
  });

  it('un asesor y el observador no pueden', async () => {
    for (const role of ['ADVISOR', 'VIEWER'] as const) {
      const { service, as, p } = conBorrado(role, ['a']);
      await expect(as(() => service.removeMany(['a']))).rejects.toBeInstanceOf(ForbiddenException);
      expect(p.person.deleteMany).not.toHaveBeenCalled();
    }
  });
});
