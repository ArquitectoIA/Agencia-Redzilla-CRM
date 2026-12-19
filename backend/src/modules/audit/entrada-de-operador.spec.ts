import { describe, expect, it, vi } from 'vitest';
import { operadorEntroConMotivo } from './entrada-de-operador.js';
import { VIGENCIA_DE_ENTRADA_MS } from './acciones-del-equipo.js';

describe('operadorEntroConMotivo (G3)', () => {
  const ahora = new Date('2027-01-10T15:00:00.000Z');

  it('es verdadero si hay una entrada anotada por esa persona a esa cuenta dentro de la vigencia', async () => {
    const count = vi.fn(async (_q: unknown) => 1);
    expect(await operadorEntroConMotivo({ auditLog: { count } } as never, 'op1', 'a1', ahora)).toBe(true);
    expect(count).toHaveBeenCalledWith({
      where: { action: 'account.entered', actorId: 'op1', entity: 'Account', entityId: 'a1', createdAt: { gte: new Date(ahora.getTime() - VIGENCIA_DE_ENTRADA_MS) } },
    });
  });

  it('es falso sin entrada anotada', async () => {
    expect(await operadorEntroConMotivo({ auditLog: { count: vi.fn(async () => 0) } } as never, 'op1', 'a1', ahora)).toBe(false);
  });
});
