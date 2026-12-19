import { afterEach, describe, expect, it, vi } from 'vitest';
import { REVISION_DE_ENTRADA_MS, RealtimeGateway } from './realtime.gateway.js';

vi.mock('../../config/env.js', () => ({ env: () => ({ JWT_ACCESS_SECRET: 'x'.repeat(32) }) }));

/** G3 · En el tiempo real, el operador que no es miembro activo entra a una cuenta solo con el motivo anotado, y lo pierde al caducar. */
function montar(o: { operador?: boolean; miembro?: { id: string; isActive: boolean } | null; entradas?: number[] }) {
  const entradas = [...(o.entradas ?? [0])];
  const prisma = {
    user: { findUnique: vi.fn(async () => ({ id: 'u1', isPlatformAdmin: o.operador ?? true })) },
    membership: { findUnique: vi.fn(async () => o.miembro ?? null), update: vi.fn(async () => undefined) },
    account: { findUnique: vi.fn(async () => ({ planVenceEl: null })) },
    auditLog: { count: vi.fn(async () => (entradas.length > 1 ? entradas.shift()! : entradas[0]!)) },
  };
  const realtime = { toAccount: vi.fn(), attach: vi.fn() };
  const jwt = { verifyAsync: vi.fn(async () => ({ sub: 'u1' })) };
  const g = new RealtimeGateway(jwt as never, prisma as never, realtime as never, { emit: vi.fn() } as never);
  const client = {
    data: {} as Record<string, unknown>,
    handshake: { auth: { token: 't', accountId: 'a1' } },
    join: vi.fn(async () => undefined),
    disconnected: false,
    disconnect: vi.fn(),
  };
  return { g, client, prisma };
}
const unirse = (c: ReturnType<typeof montar>) => c.g.handleConnection(c.client as never);
const salas = (c: ReturnType<typeof montar>) => c.client.join.mock.calls.map((x) => (x as unknown as string[])[0]);

afterEach(() => vi.useRealTimers());

describe('RealtimeGateway · entrar a una cuenta con motivo (G3)', () => {
  it('el operador sin motivo anotado no entra a la sala de la cuenta', async () => {
    const c = montar({ entradas: [0] });
    await unirse(c);
    expect(salas(c)).toEqual(['user:u1']);
    expect(c.client.data.accountId).toBeUndefined();
  });

  it('con el motivo anotado entra a la sala de la cuenta', async () => {
    const c = montar({ entradas: [1] });
    await unirse(c);
    expect(salas(c)).toContain('account:a1');
    expect(c.prisma.auditLog.count).toHaveBeenCalledWith({ where: expect.objectContaining({ actorId: 'u1', entityId: 'a1', action: 'account.entered' }) });
    c.g.handleDisconnect(c.client as never).catch(() => undefined);
  });

  it('el operador con membresía INACTIVA también necesita el motivo', async () => {
    const c = montar({ miembro: { id: 'm1', isActive: false }, entradas: [0] });
    await unirse(c);
    expect(salas(c)).not.toContain('account:a1');
  });

  it('el operador con membresía activa entra sin motivo y no se consulta la entrada', async () => {
    const c = montar({ miembro: { id: 'm1', isActive: true }, entradas: [0] });
    await unirse(c);
    expect(salas(c)).toContain('account:a1');
    expect(c.prisma.auditLog.count).not.toHaveBeenCalled();
    c.g.handleDisconnect(c.client as never).catch(() => undefined);
  });

  it('quien no es operador ni miembro no entra', async () => {
    const c = montar({ operador: false, entradas: [1] });
    await unirse(c);
    expect(salas(c)).not.toContain('account:a1');
  });

  it('la revisión es cada 5 minutos', () => {
    expect(REVISION_DE_ENTRADA_MS).toBe(300_000);
  });

  it('un socket de operador abierto se corta cuando el permiso caduca, y la revisión pregunta por ese operador y esa cuenta', async () => {
    vi.useFakeTimers();
    const c = montar({ entradas: [1, 1, 0] });
    await unirse(c);
    await vi.advanceTimersByTimeAsync(REVISION_DE_ENTRADA_MS);
    expect(c.client.disconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(REVISION_DE_ENTRADA_MS * 2);
    expect(c.client.disconnect).toHaveBeenCalledWith(true);
    for (const llamada of c.prisma.auditLog.count.mock.calls as unknown as unknown[][]) {
      expect(llamada[0]).toEqual({ where: expect.objectContaining({ actorId: 'u1', entityId: 'a1', action: 'account.entered' }) });
    }
  });

  it('si la base falla en una revisión no se expulsa a nadie', async () => {
    vi.useFakeTimers();
    const c = montar({ entradas: [1] });
    await unirse(c);
    c.prisma.auditLog.count.mockRejectedValueOnce(new Error('base caída'));
    await vi.advanceTimersByTimeAsync(REVISION_DE_ENTRADA_MS);
    expect(c.client.disconnect).not.toHaveBeenCalled();
  });

  it('al cerrarse el socket se apaga su reloj: ya no se consulta nada', async () => {
    vi.useFakeTimers();
    const c = montar({ entradas: [1] });
    await unirse(c);
    const consultas = c.prisma.auditLog.count.mock.calls.length;
    await c.g.handleDisconnect({ ...c.client, nsp: { in: () => ({ fetchSockets: async () => [] }) } } as never).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(REVISION_DE_ENTRADA_MS * 3);
    expect(c.prisma.auditLog.count.mock.calls.length).toBe(consultas);
  });

  it('si el socket ya se cerró mientras se comprobaba el permiso, no se deja reloj', async () => {
    vi.useFakeTimers();
    const c = montar({ entradas: [1] });
    c.client.disconnected = true;
    const antes = vi.getTimerCount();
    await unirse(c);
    expect(vi.getTimerCount()).toBe(antes);
  });

  it('el operador con membresía inactiva no figura «en línea» en esa membresía', async () => {
    const c = montar({ miembro: { id: 'm1', isActive: false }, entradas: [1] });
    await unirse(c);
    expect(c.prisma.membership.update).not.toHaveBeenCalled();
  });
});
