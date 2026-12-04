import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * «Vaciar chat»: saca a la persona de la bandeja y limpia sus chats, etiquetas y notas, para todo el equipo. El contacto,
 * sus oportunidades y sus tareas se quedan.
 */
function setup(f: { role?: 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER'; found?: unknown } = {}) {
  const prisma = {
    conversation: {
      findFirst: vi.fn(async (_a?: unknown) => (f.found === undefined ? { id: 'c1', personId: 'p1' } : f.found)),
      findMany: vi.fn(async () => [{ id: 'c1' }, { id: 'c2' }]),
      deleteMany: vi.fn(async (a: unknown) => a),
    },
    opportunity: { updateMany: vi.fn(async (a: unknown) => a) },
    task: { updateMany: vi.fn(async (a: unknown) => a) },
    personTag: { deleteMany: vi.fn(async (a: unknown) => a) },
    personNote: { deleteMany: vi.fn(async (a: unknown) => a) },
    person: { delete: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, {} as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, prisma, realtime };
}

describe('Vaciar chat', () => {
  it('borra todos los chats de la persona, sus etiquetas y las notas de su ficha, y avisa al equipo', async () => {
    const { service, as, prisma, realtime } = setup();
    const r = await as(() => service.clearChat('c1'));
    expect(r).toEqual({ ok: true, chats: 2 });
    expect(prisma.conversation.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', id: { in: ['c1', 'c2'] } } });
    expect(prisma.personTag.deleteMany).toHaveBeenCalledWith({ where: { personId: 'p1', person: { accountId: 'acc-1' } } });
    expect(prisma.personNote.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', personId: 'p1' } });
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'conversation.deleted', { id: 'c1' });
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'conversation.deleted', { id: 'c2' });
  });

  it('el contacto NO se elimina; sus oportunidades y tareas se sueltan del chat sin borrarse', async () => {
    const { service, as, prisma } = setup();
    await as(() => service.clearChat('c1'));
    expect(prisma.person.delete).not.toHaveBeenCalled();
    expect(prisma.person.deleteMany).not.toHaveBeenCalled();
    expect(prisma.opportunity.updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: { in: ['c1', 'c2'] } }, data: { conversationId: null } });
    expect(prisma.task.updateMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: { in: ['c1', 'c2'] } }, data: { conversationId: null } });
  });

  it('quien gestiona el equipo puede; un asesor y el observador no', async () => {
    const gestor = setup({ role: 'MANAGER' });
    await gestor.as(() => gestor.service.clearChat('c1'));
    expect(gestor.prisma.conversation.deleteMany).toHaveBeenCalled();
    for (const role of ['ADVISOR', 'VIEWER'] as const) {
      const s = setup({ role });
      await expect(s.as(() => s.service.clearChat('c1'))).rejects.toBeInstanceOf(ForbiddenException);
      expect(s.prisma.conversation.deleteMany).not.toHaveBeenCalled();
    }
  });

  it('un chat de otra cuenta no se vacía', async () => {
    const { service, as, prisma } = setup({ found: null });
    await expect(as(() => service.clearChat('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.conversation.deleteMany).not.toHaveBeenCalled();
  });
});
