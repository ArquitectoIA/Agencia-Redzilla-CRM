import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { RoutingService } from './routing.service.js';

function setup(opts: { tenia: string | null; notaFalla?: boolean; lecturaFalla?: boolean }) {
  const addSystemNote = vi.fn(async () => {
    if (opts.notaFalla) throw new Error('boom');
    return {};
  });
  const updateForSystem = vi.fn(async () => ({ personId: 'p1', person: { name: 'Cliente' } }));
  const inbox = { get: vi.fn(async () => ({ assigneeId: opts.tenia })), findForSystem: vi.fn(async () => {
      if (opts.lecturaFalla) throw new Error('lectura');
      return { assigneeId: opts.tenia };
    }), updateForSystem, addSystemNote };
  const prisma = {
    assignmentLog: { create: vi.fn(async () => ({})) },
    membership: { findUnique: vi.fn(async () => ({ presence: 'ONLINE' })) },
    routingState: { upsert: vi.fn(async () => ({})) },
  };
  const users = { namesById: vi.fn(async () => new Map([['ana', 'Ana'], ['beto', 'Beto'], ['gina', 'Gina']])) };
  const events = { publish: vi.fn(async () => undefined) };
  const service = new RoutingService(
    prisma as never,
    { toUser: vi.fn() } as never,
    events as never,
    inbox as never,
    users as never,
    { setOwner: vi.fn(async () => undefined) } as never,
    { setOwnerForConversation: vi.fn(async () => undefined) } as never,
    {} as never,
    {} as never,
  );
  const comoGina = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'gina', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { service, comoGina, addSystemNote, updateForSystem, events };
}

describe('Asignar deja una nota del sistema en el chat', () => {
  it('manual: nota marcada como «assignment» con quién lo cambió, de quién y a quién', async () => {
    const { service, comoGina, addSystemNote } = setup({ tenia: 'ana' });
    await comoGina(() => service.assignManual('c1', 'beto'));
    expect(addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '🔁 Gina cambió el chat de Ana a Beto.', 'SYSTEM', { kind: 'assignment' });
  });

  it('no deja nota si se asigna al mismo que ya lo tenía', async () => {
    const { service, comoGina, addSystemNote } = setup({ tenia: 'ana' });
    await comoGina(() => service.assignManual('c1', 'ana'));
    expect(addSystemNote).not.toHaveBeenCalled();
  });

  it('el reparto automático de un chat nuevo no deja nota', async () => {
    const { service, addSystemNote } = setup({ tenia: null });
    await service.assign('acc-1', 'c1', 'beto', 'ROUND_ROBIN');
    expect(addSystemNote).not.toHaveBeenCalled();
  });

  it('automático por demora: pasa de una persona a otra y deja nota con su motivo', async () => {
    const { service, addSystemNote } = setup({ tenia: 'ana' });
    await service.assign('acc-1', 'c1', 'beto', 'SLA_BREACH');
    expect(addSystemNote).toHaveBeenCalledWith('acc-1', 'c1', '⏱️ El chat pasó de Ana a Beto por demora en responder.', 'SYSTEM', { kind: 'assignment' });
  });

  it('si no se puede saber quién lo tenía, no inventa la nota y la asignación sigue valiendo', async () => {
    const { service, comoGina, addSystemNote, updateForSystem } = setup({ tenia: 'ana', lecturaFalla: true });
    await expect(comoGina(() => service.assignManual('c1', 'beto'))).resolves.toBeDefined();
    expect(updateForSystem).toHaveBeenCalled();
    expect(addSystemNote).not.toHaveBeenCalled();
  });

  it('si la nota falla, la asignación sigue valiendo y se avisa al resto del sistema', async () => {
    const { service, comoGina, updateForSystem, events } = setup({ tenia: 'ana', notaFalla: true });
    await expect(comoGina(() => service.assignManual('c1', 'beto'))).resolves.toBeDefined();
    expect(updateForSystem).toHaveBeenCalled();
    expect(events.publish).toHaveBeenCalledWith('acc-1', 'conversation.assigned', expect.objectContaining({ toUserId: 'beto' }));
  });
});
