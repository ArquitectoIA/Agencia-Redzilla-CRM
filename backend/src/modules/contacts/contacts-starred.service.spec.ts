import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsStarredService } from './contacts-starred.service.js';

function setup(found: object | null = { id: 'm1' }) {
  const at = new Date('2026-12-12T10:00:00Z');
  const prisma = {
    message: {
      findFirst: vi.fn(async () => found),
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => [{ id: 'm1', conversationId: 'c1', direction: 'INBOUND', type: 'TEXT', body: 'Quiero el plan Pro', createdAt: at, starredAt: at, conversation: { channel: { name: 'WhatsApp Ventas' } } }]),
    },
  };
  const service = new ContactsStarredService(prisma as never);
  const as = <T>(fn: () => T, role = 'ADVISOR') => TenantContext.run({ accountId: 'a1', userId: 'u1', role } as TenantScope, fn);
  return { service, prisma, as };
}

describe('ContactsStarredService', () => {
  it('lista los destacados de la persona, del más reciente al más antiguo, con su canal y quién lo escribió', async () => {
    const { service, prisma, as } = setup();
    const r = await as(() => service.forPerson('p1'));
    expect(r).toEqual([expect.objectContaining({ id: 'm1', channelName: 'WhatsApp Ventas', direction: 'IN', body: 'Quiero el plan Pro' })]);
    expect(prisma.message.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'a1', starredAt: { not: null }, conversation: { personId: 'p1' } }, orderBy: { starredAt: 'desc' } }));
  });

  it('destaca y quita el destacado guardando quién lo hizo', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.set('c1', 'm1', true));
    expect(prisma.message.update).toHaveBeenLastCalledWith({ where: { id: 'm1' }, data: { starredAt: expect.any(Date), starredById: 'u1' } });
    await as(() => service.set('c1', 'm1', false));
    expect(prisma.message.update).toHaveBeenLastCalledWith({ where: { id: 'm1' }, data: { starredAt: null, starredById: null } });
  });

  it('solo busca mensajes de la cuenta y del chat indicados (otra cuenta no llega a ellos)', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.set('c1', 'm1', true));
    expect(prisma.message.findFirst).toHaveBeenCalledWith({ where: { id: 'm1', conversationId: 'c1', accountId: 'a1' }, select: { id: true } });
  });

  it('un mensaje de otra cuenta o chat no existe; el observador no puede destacar', async () => {
    await expect(setup(null).as(() => setup(null).service.set('c1', 'zzz', true))).rejects.toBeInstanceOf(NotFoundException);
    const { service, prisma, as } = setup();
    await expect(as(() => service.set('c1', 'm1', true), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.message.update).not.toHaveBeenCalled();
  });
});
