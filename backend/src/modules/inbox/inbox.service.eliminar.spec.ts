import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * «Vaciar chat» limpia la conversación (mensajes, notas, etiquetas…) pero el chat sigue en la bandeja. «Eliminar chat» hace
 * lo mismo y además lo saca de la bandeja (como en WhatsApp: solo se encuentra buscándolo). En ambos el contacto se queda.
 */
function setup(f: { role?: 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER'; found?: unknown } = {}) {
  const prisma = {
    conversation: {
      findFirst: vi.fn(async (_a?: unknown) => (f.found === undefined ? { id: 'c1', personId: 'p1' } : f.found)),
      update: vi.fn(async (a: unknown) => a),
      deleteMany: vi.fn(),
    },
    message: { deleteMany: vi.fn(async (a: unknown) => a) },
    scheduledReminder: { deleteMany: vi.fn(async (a: unknown) => a) },
    conversationUserState: { updateMany: vi.fn(async (a: unknown) => a) },
    personTag: { deleteMany: vi.fn(async (a: unknown) => a) },
    personNote: { deleteMany: vi.fn(async (a: unknown) => a) },
    person: { delete: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService(prisma as never, realtime as never, {} as never, {} as never, {} as never, {} as never);
  vi.spyOn(service, 'emitConversation').mockResolvedValue(undefined as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: f.role ?? 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, prisma, realtime };
}

describe('Vaciar chat', () => {
  it('borra mensajes, recordatorios, etiquetas y notas de la ficha, pero deja el chat (no lo oculta ni lo borra)', async () => {
    const { service, as, prisma } = setup();
    await as(() => service.clearChat('c1'));
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1' } });
    expect(prisma.scheduledReminder.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', conversationId: 'c1' } });
    expect(prisma.personTag.deleteMany).toHaveBeenCalledWith({ where: { personId: 'p1', person: { accountId: 'acc-1' } } });
    expect(prisma.personNote.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', personId: 'p1' } });
    const data = (prisma.conversation.update.mock.calls[0]![0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ lastMessagePreview: null, unreadCount: 0, awaitingSince: null, slaDueAt: null, summary: null });
    expect(data.hiddenAt).toBeUndefined();
    expect(prisma.conversation.deleteMany).not.toHaveBeenCalled();
    expect(prisma.person.delete).not.toHaveBeenCalled();
  });
});

describe('Eliminar chat', () => {
  it('lo vacía igual y además lo oculta de la bandeja; el chat y el contacto no se borran', async () => {
    const { service, as, prisma, realtime } = setup();
    await as(() => service.deleteChat('c1'));
    expect(prisma.message.deleteMany).toHaveBeenCalled();
    expect(prisma.personTag.deleteMany).toHaveBeenCalled();
    const data = (prisma.conversation.update.mock.calls[0]![0] as { data: Record<string, unknown> }).data;
    expect(data.hiddenAt).toBeInstanceOf(Date);
    expect(prisma.conversation.deleteMany).not.toHaveBeenCalled();
    expect(prisma.person.delete).not.toHaveBeenCalled();
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'conversation.deleted', { id: 'c1' });
  });
});

describe('Vaciar y eliminar: permisos', () => {
  it('quien gestiona el equipo puede; un asesor y el observador no', async () => {
    const gestor = setup({ role: 'MANAGER' });
    await gestor.as(() => gestor.service.deleteChat('c1'));
    expect(gestor.prisma.message.deleteMany).toHaveBeenCalled();
    for (const role of ['ADVISOR', 'VIEWER'] as const) {
      for (const accion of ['clearChat', 'deleteChat'] as const) {
        const s = setup({ role });
        await expect(s.as(() => s.service[accion]('c1'))).rejects.toBeInstanceOf(ForbiddenException);
        expect(s.prisma.message.deleteMany).not.toHaveBeenCalled();
      }
    }
  });

  it('un chat de otra cuenta no se toca', async () => {
    const { service, as, prisma } = setup({ found: null });
    await expect(as(() => service.clearChat('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(as(() => service.deleteChat('ajeno'))).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.message.deleteMany).not.toHaveBeenCalled();
  });
});

describe('Los chats eliminados no salen en la bandeja, salvo al buscar', () => {
  function conLista() {
    const { service, as, prisma } = setup();
    const findMany = vi.fn(async (_a: Record<string, any>) => []);
    (prisma.conversation as Record<string, unknown>).findMany = findMany;
    (prisma as Record<string, unknown>).conversationUserState = { findMany: vi.fn(async () => []) };
    (prisma as Record<string, unknown>).membership = { findFirst: vi.fn(async () => ({ createdAt: new Date() })) };
    (prisma as Record<string, unknown>).$queryRaw = vi.fn(async () => []);
    return { service, as, findMany };
  }

  it('la lista normal los deja fuera', async () => {
    const { service, as, findMany } = conLista();
    await as(() => service.list({ view: 'all' }));
    expect(JSON.stringify(findMany.mock.calls[0]![0].where)).toContain('"hiddenAt":null');
  });

  it('con una búsqueda sí pueden salir (por nombre o por número)', async () => {
    const { service, as, findMany } = conLista();
    await as(() => service.list({ view: 'all', search: 'Laura' }));
    expect(JSON.stringify(findMany.mock.calls[0]![0].where)).not.toContain('"hiddenAt":null');
  });
});

describe('Silenciar por horas', () => {
  it('«personalizado» silencia las horas que se elijan', async () => {
    const { service, as, prisma } = setup();
    vi.spyOn(service, 'get').mockResolvedValue({ id: 'c1' } as never);
    const upsert = vi.fn(async (a: unknown) => a);
    (prisma as Record<string, unknown>).conversationUserState = { upsert, findMany: vi.fn(async () => []) };
    (prisma as Record<string, unknown>).membership = { findFirst: vi.fn(async () => ({ createdAt: new Date() })) };
    const antes = Date.now();
    await as(() => service.setMuted('c1', { hours: 5 }));
    const data = (upsert.mock.calls[0]![0] as { update: { mutedUntil: Date; mutedForever: boolean } }).update;
    expect(data.mutedForever).toBe(false);
    expect(data.mutedUntil.getTime() - antes).toBeGreaterThanOrEqual(5 * 3_600_000 - 1000);
    expect(data.mutedUntil.getTime() - antes).toBeLessThan(5 * 3_600_000 + 5000);
  });
});
