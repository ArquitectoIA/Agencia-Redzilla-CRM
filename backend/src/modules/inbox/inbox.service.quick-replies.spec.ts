import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

function setup(over: Record<string, unknown> = {}) {
  const quickReply = {
    create: vi.fn().mockResolvedValue({ id: 'q1' }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    findFirst: vi.fn().mockResolvedValue({ id: 'q1', shortcut: 'hola', content: 'Hola' }),
    ...over,
  };
  const service = new InboxService({ quickReply } as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, as, quickReply };
}
const choqueDeUnico = Object.assign(new Error('unique'), { code: 'P2002' });

describe('Respuestas rápidas: editar y borrar', () => {
  it('edita solo lo que llega y solo en la cuenta activa', async () => {
    const { service, as, quickReply } = setup();
    await as(() => service.updateQuickReply('q1', { content: 'Nuevo texto' }));
    expect(quickReply.updateMany).toHaveBeenCalledWith({ where: { id: 'q1', accountId: 'acc-1' }, data: { content: 'Nuevo texto' } });
  });

  it('si no existe en esta cuenta, responde que no se encontró', async () => {
    const { service, as } = setup({ updateMany: vi.fn().mockResolvedValue({ count: 0 }) });
    await expect(as(() => service.updateQuickReply('otra', { content: 'x' }))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un atajo repetido es un conflicto claro, al crear y al editar', async () => {
    const crear = setup({ create: vi.fn().mockRejectedValue(choqueDeUnico) });
    await expect(crear.as(() => crear.service.createQuickReply('hola', 'Hola'))).rejects.toBeInstanceOf(ConflictException);
    const editar = setup({ updateMany: vi.fn().mockRejectedValue(choqueDeUnico) });
    await expect(editar.as(() => editar.service.updateQuickReply('q1', { shortcut: 'hola' }))).rejects.toBeInstanceOf(ConflictException);
  });

  it('borra solo en la cuenta activa y avisa si no existía', async () => {
    const { service, as, quickReply } = setup();
    await as(() => service.deleteQuickReply('q1'));
    expect(quickReply.deleteMany).toHaveBeenCalledWith({ where: { id: 'q1', accountId: 'acc-1' } });
    const vacio = setup({ deleteMany: vi.fn().mockResolvedValue({ count: 0 }) });
    await expect(vacio.as(() => vacio.service.deleteQuickReply('x'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
