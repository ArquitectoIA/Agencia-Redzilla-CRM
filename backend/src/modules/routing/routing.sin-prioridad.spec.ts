import { describe, expect, it, vi } from 'vitest';
import { RoutingService } from './routing.service.js';

/** Sin asesor conectado el chat queda «Sin asignar» y NO se marca con una prioridad que lo deje pegado arriba de la lista. */
describe('Asignación automática sin nadie conectado', () => {
  it('no asigna ni toca la prioridad del chat', async () => {
    const updateForSystem = vi.fn();
    const prisma = { routingState: { findUnique: vi.fn(async () => null) } };
    const inbox = { openLoadByUser: vi.fn(async () => new Map()), updateForSystem };
    const users = { advisorsForRouting: vi.fn(async () => []) };
    const service = new RoutingService(prisma as never, {} as never, {} as never, inbox as never, users as never, {} as never, {} as never, {} as never, {} as never);
    const r = await service.autoAssign('acc-1', 'c1', 'NEW' as never);
    expect(r).toBeNull();
    expect(updateForSystem).not.toHaveBeenCalled();
  });
});
