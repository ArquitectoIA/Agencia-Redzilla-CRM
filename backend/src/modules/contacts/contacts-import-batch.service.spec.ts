import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsImportBatchService } from './contacts-import-batch.service.js';

const NOW = new Date('2026-12-12T12:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

function setup(batch: object | null, free: string[] = ['p1', 'p2'], existing = 2) {
  const prisma = {
    contactImportBatch: {
      create: vi.fn(async ({ data }: { data: { created: number } }) => ({ id: 'b1', createdAt: NOW, ...data })),
      findFirst: vi.fn(async () => batch),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    person: { findMany: vi.fn(async () => free.map((id) => ({ id }))), count: vi.fn(async () => existing) },
  };
  const identity = { removeMany: vi.fn(async (ids: string[]) => ({ deleted: ids.length })) };
  const audit = { log: vi.fn() };
  const service = new ContactsImportBatchService(prisma as never, identity as never, audit as never);
  const as = <T>(fn: () => T) => TenantContext.run({ accountId: 'a1', userId: 'u1', role: 'MANAGER' } as TenantScope, fn);
  return { service, prisma, identity, as };
}

describe('ContactsImportBatchService', () => {
  it('anota la carga con quiénes creó; sin contactos nuevos no anota nada', async () => {
    const { service, prisma, as } = setup(null);
    expect(await as(() => service.record([]))).toBeNull();
    const v = await as(() => service.record(['p1', 'p2']));
    expect(v?.created).toBe(2);
    expect(prisma.contactImportBatch.create).toHaveBeenCalledTimes(1);
  });

  it('deshacer borra a los creados que no tienen nada propio y cuenta los que se conservan', async () => {
    const { service, identity, prisma, as } = setup({ id: 'b1', personIds: ['p1', 'p2', 'p3'], createdAt: minutesAgo(3), undoneAt: null }, ['p1', 'p2'], 3);
    const r = await as(() => service.undo('b1', NOW));
    expect(r).toEqual({ deleted: 2, kept: 1 });
    expect(identity.removeMany).toHaveBeenCalledWith(['p1', 'p2']);
    const where = (prisma.person.findMany.mock.calls[0] as unknown as [{ where: object }])[0].where;
    expect(where).toMatchObject({ conversations: { none: {} }, notes: { none: {} }, calls: { none: {} } });
  });

  it('pasados 10 minutos ya no se puede deshacer', async () => {
    const { service, as } = setup({ id: 'b1', personIds: ['p1'], createdAt: minutesAgo(11), undoneAt: null });
    await expect(as(() => service.undo('b1', NOW))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no se deshace dos veces', async () => {
    const yaHecha = setup({ id: 'b1', personIds: ['p1'], createdAt: minutesAgo(1), undoneAt: NOW });
    await expect(yaHecha.as(() => yaHecha.service.undo('b1', NOW))).rejects.toBeInstanceOf(BadRequestException);
    const carrera = setup({ id: 'b1', personIds: ['p1'], createdAt: minutesAgo(1), undoneAt: null });
    carrera.prisma.contactImportBatch.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(carrera.as(() => carrera.service.undo('b1', NOW))).rejects.toBeInstanceOf(BadRequestException);
    expect(carrera.identity.removeMany).not.toHaveBeenCalled();
  });

  it('una carga de otra cuenta o inexistente no se encuentra', async () => {
    const { service, as } = setup(null);
    await expect(as(() => service.undo('x', NOW))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('aislamiento entre cuentas', () => {
  it('la carga reciente, deshacer y el historial solo miran la cuenta de quien pregunta', async () => {
    const { service, prisma, as } = setup({ id: 'b1', createdAt: NOW, undoneAt: null, personIds: ['p1'], created: 1 });
    (prisma as Record<string, unknown>).auditLog = { findMany: vi.fn(async () => []) };
    await as(() => service.recent(NOW));
    expect(prisma.contactImportBatch.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ accountId: 'a1' }) }));
    await as(() => service.undo('b1', NOW));
    expect(prisma.contactImportBatch.findFirst).toHaveBeenLastCalledWith({ where: { id: 'b1', accountId: 'a1' } });
    await as(() => service.history());
    expect((prisma as unknown as { auditLog: { findMany: ReturnType<typeof vi.fn> } }).auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ accountId: 'a1' }) }));
  });
  it('una carga de otra cuenta no existe', async () => {
    const { service, as } = setup(null);
    await expect(as(() => service.undo('ajena', NOW))).rejects.toBeInstanceOf(NotFoundException);
  });
});
