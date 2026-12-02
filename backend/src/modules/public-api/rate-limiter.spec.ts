import { RateLimiter, type CounterStore } from './rate-limiter.js';

/** Contador en memoria con la misma semántica que Redis: la ventana nace en el primer golpe. */
function memoryStore(now: () => number) {
  const entries = new Map<string, { count: number; expiresAt: number }>();
  const store: CounterStore = {
    async hit(key, windowSeconds) {
      let entry = entries.get(key);
      if (!entry || entry.expiresAt <= now()) {
        entry = { count: 0, expiresAt: now() + windowSeconds * 1000 };
        entries.set(key, entry);
      }
      entry.count += 1;
      return { count: entry.count, ttlSeconds: Math.ceil((entry.expiresAt - now()) / 1000) };
    },
  };
  return { store, entries };
}

describe('RateLimiter (C1–C6)', () => {
  let t = 1_000_000;
  const now = () => t;
  beforeEach(() => {
    t = 1_000_000;
  });

  it('C1/C2: deja pasar hasta el tope y dice cuánto queda', async () => {
    const { store } = memoryStore(now);
    const limiter = new RateLimiter(store, 3);
    const first = await limiter.check('key-1');
    expect(first).toEqual({ allowed: true, limit: 3, remaining: 2, resetSeconds: 60 });
    expect((await limiter.check('key-1'))?.remaining).toBe(1);
    expect((await limiter.check('key-1'))?.remaining).toBe(0);
  });

  it('C1: la petición siguiente al tope se rechaza con los segundos para reintentar', async () => {
    const { store } = memoryStore(now);
    const limiter = new RateLimiter(store, 2);
    await limiter.check('key-1');
    await limiter.check('key-1');
    t += 20_000;
    const blocked = await limiter.check('key-1');
    expect(blocked).toEqual({ allowed: false, limit: 2, remaining: 0, resetSeconds: 40 });
    // seguir golpeando no baja el cupo por debajo de cero
    expect((await limiter.check('key-1'))?.remaining).toBe(0);
  });

  it('C3: el contador es por llave', async () => {
    const { store } = memoryStore(now);
    const limiter = new RateLimiter(store, 1);
    await limiter.check('key-1');
    expect((await limiter.check('key-1'))?.allowed).toBe(false);
    expect((await limiter.check('key-2'))?.allowed).toBe(true);
  });

  it('C5: al terminar la ventana el cupo se restablece', async () => {
    const { store } = memoryStore(now);
    const limiter = new RateLimiter(store, 1);
    await limiter.check('key-1');
    expect((await limiter.check('key-1'))?.allowed).toBe(false);
    t += 61_000;
    expect(await limiter.check('key-1')).toMatchObject({ allowed: true, remaining: 0 });
  });

  it('C6: si el contador falla se deja pasar (null) y no se propaga el error', async () => {
    const failing: CounterStore = {
      hit: async () => {
        throw new Error('ECONNREFUSED redis://usuario:clave@host');
      },
    };
    const limiter = new RateLimiter(failing, 5);
    await expect(limiter.check('key-1')).resolves.toBeNull();
  });

  it('la clave del contador lleva el id de la llave, nunca el secreto', async () => {
    const { store, entries } = memoryStore(now);
    await new RateLimiter(store, 5).check('key-abc');
    expect([...entries.keys()]).toEqual(['redzy:ratelimit:apikey:key-abc']);
  });
});
