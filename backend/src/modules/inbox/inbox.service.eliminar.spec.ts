import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** Eliminar el chat: definitivo y para todo el equipo; la persona, sus oportunidades y sus tareas se quedan. */
function setup(f: { role?: 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER'; found?: unknown } = {}) {
  const prisma = {
    conversation: { findFirst: vi.fn(async (_a?: unknown) => (f.found === undefined ? { id: 'c1', personId: 'p1' } : f.found)), delete: vi.fn(async (a: unknown) => a) },
    opportunity: { updateMany: vi.fn(async (a: unknown) => a) },
    task: { updateMany: vi.fn(async (a: unknown) => a) },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, {} as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, prisma, realtime };
}

describe('Eliminar chat', () => {
  it('borra el chat, suelta oportunidades y tareas sin borrarlas, y avisa al equipo', async () => {
    const { service, as, prisma, realtime } = setup();
    await as(() => service.deleteConversation('c1'));
    expect(prisma.conversation.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
    expect(prisma.opportunity.updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1' }, data: { conversationId: null } });
    expect(prisma.task.updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1' }, data: { conversationId: null } });
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'conversation.deleted', { id: 'c1' });
  });

  it('quien gestiona el equipo puede; un asesor y el observador no', async () => {
    const gestor = setup({ role: 'MANAGER' });
    await gestor.as(() => gestor.service.deleteConversation('c1'));
    expect(gestor.prisma.conversation.delete).toHaveBeenCalled();
    for (const role of ['ADVISOR', 'VIEWER'] as const) {
      const s = setup({ role });
      await expect(s.as(() => s.service.deleteConversation('c1'))).rejects.toBeInstanceOf(ForbiddenException);
      expect(s.prisma.conversation.delete).not.toHaveBeenCalled();
    }
  });

  it('un chat de otra cuenta no se elimina', async () => {
    const { service, as, prisma } = setup({ found: null });
    await expect(as(() => service.deleteConversation('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.conversation.delete).not.toHaveBeenCalled();
  });
});
