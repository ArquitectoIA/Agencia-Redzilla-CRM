import { RateLimiter, type WindowStore, type WindowTake } from './rate-limiter.js';

/**
 * Aquí solo se prueba cómo el limitador traduce lo que responde el almacén (estado, cupo restante,
 * segundos para reintentar, falla abierta). El algoritmo de la ventana deslizante vive en Redis y se
 * prueba contra Redis real en test/rate-limiter-redis.e2e-spec.ts.
 */
function scriptedStore(result: WindowTake | Error) {
  const take = vi.fn(async (_key: string, _limit: number, _windowMs: number): Promise<WindowTake> => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { store: { take } as WindowStore, take };
}

describe('RateLimiter (C1, C2, C6)', () => {
  it('C2: una petición aceptada informa el cupo que queda', async () => {
    const { store } = scriptedStore({ allowed: true, count: 1, resetMs: 60_000 });
    expect(await new RateLimiter(store, 3).check('key-1')).toEqual({ allowed: true, limit: 3, remaining: 2, resetSeconds: 60 });
  });

  it('C2: en la última petición aceptada el cupo restante es 0', async () => {
    const { store } = scriptedStore({ allowed: true, count: 3, resetMs: 41_000 });
    expect(await new RateLimiter(store, 3).check('key-1')).toEqual({ allowed: true, limit: 3, remaining: 0, resetSeconds: 41 });
  });

  it('C1: una rechazada dice cuántos segundos faltan para que se libere un cupo, redondeando hacia arriba', async () => {
    const { store } = scriptedStore({ allowed: false, count: 3, resetMs: 12_300 });
    expect(await new RateLimiter(store, 3).check('key-1')).toEqual({ allowed: false, limit: 3, remaining: 0, resetSeconds: 13 });
  });

  it('el tiempo de espera nunca baja de 1 segundo, para que Retry-After sea útil', async () => {
    for (const resetMs of [0, 1, 400]) {
      const { store } = scriptedStore({ allowed: false, count: 3, resetMs });
      expect((await new RateLimiter(store, 3).check('key-1'))?.resetSeconds).toBe(1);
    }
  });

  it('el cupo restante nunca es negativo', async () => {
    const { store } = scriptedStore({ allowed: false, count: 99, resetMs: 5_000 });
    expect((await new RateLimiter(store, 3).check('key-1'))?.remaining).toBe(0);
  });

  it('C3: pide la ventana de 60 s con el tope y la clave de esa llave, nunca con el secreto', async () => {
    const { store, take } = scriptedStore({ allowed: true, count: 1, resetMs: 60_000 });
    const limiter = new RateLimiter(store, 120);
    await limiter.check('key-abc');
    await limiter.check('key-xyz');
    expect(take).toHaveBeenNthCalledWith(1, 'redzy:ratelimit:apikey:key-abc', 120, 60_000);
    expect(take).toHaveBeenNthCalledWith(2, 'redzy:ratelimit:apikey:key-xyz', 120, 60_000);
  });

  it('C6: si el contador falla se deja pasar (null) y no se propaga el error', async () => {
    const { store } = scriptedStore(new Error('ECONNREFUSED redis://usuario:clave@host'));
    await expect(new RateLimiter(store, 5).check('key-1')).resolves.toBeNull();
  });
});
