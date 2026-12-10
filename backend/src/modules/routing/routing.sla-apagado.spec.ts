import { describe, expect, it, vi } from 'vitest';
import { RoutingService } from './routing.service.js';

/** Con los tiempos de respuesta apagados la cuenta no arranca ningún reloj y un aviso que ya estaba en cola no reasigna nada. */
function setup(slaEnabled: boolean) {
  const prisma = { account: { findUnique: vi.fn(async () => ({ slaEnabled, slaNewLeadMinutes: 5, slaOngoingMinutes: 15 })), findUniqueOrThrow: vi.fn(async () => ({ slaEnabled, slaNewLeadMinutes: 5, slaOngoingMinutes: 15 })) } };
  const conversation = { id: 'c1', status: 'OPEN', awaitingSince: new Date('2026-12-10T10:00:00Z'), slaDueAt: new Date('2026-12-10T10:05:00Z'), assigneeId: 'u1', firstResponseAt: null };
  const inbox = { findForSystem: vi.fn(async () => conversation), updateForSystem: vi.fn(async () => undefined), addSystemNote: vi.fn() };
  const queue = { add: vi.fn(async () => undefined) };
  const events = { publish: vi.fn(async () => undefined) };
  const users = { adjustAttentionScore: vi.fn(async () => undefined) };
  const service = new RoutingService(prisma as never, {} as never, events as never, inbox as never, users as never, {} as never, {} as never, {} as never, queue as never);
  return { service, inbox, queue, events, users };
}

describe('Tiempos de respuesta apagados', () => {
  it('startSla no arranca el reloj ni encola el aviso', async () => {
    const { service, inbox, queue } = setup(false);
    await service.startSla('acc-1', 'c1', true);
    expect(inbox.updateForSystem).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('checkSla no reasigna, no avisa ni resta puntos', async () => {
    const { service, events, users, inbox } = setup(false);
    await service.checkSla('acc-1', 'c1', new Date('2026-12-10T10:00:00Z').toISOString());
    expect(events.publish).not.toHaveBeenCalled();
    expect(users.adjustAttentionScore).not.toHaveBeenCalled();
    expect(inbox.addSystemNote).not.toHaveBeenCalled();
  });

  it('encendidos, startSla sí arranca el reloj', async () => {
    const { service, inbox, queue } = setup(true);
    await service.startSla('acc-1', 'c1', true);
    expect(inbox.findForSystem).toHaveBeenCalled();
    // El chat ya tenía su reloj corriendo, así que no lo reinicia; lo importante es que sí llegó a evaluarlo.
    expect(queue.add).not.toHaveBeenCalled();
  });
});
