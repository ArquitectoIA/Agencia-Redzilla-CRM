/**
 * Contador de límites contra Redis real (PR 2). Requiere Redis de docker-compose.
 */
import { Redis } from 'ioredis';
import { env } from '../src/config/env.js';
import { RedisCounterStore } from '../src/modules/public-api/rate-limiter.js';

describe('RedisCounterStore (Redis real)', () => {
  const stores: RedisCounterStore[] = [];
  const spare = new Redis(env().REDIS_URL);
  const run = `e2e:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const newStore = () => {
    const store = new RedisCounterStore(env().REDIS_URL);
    stores.push(store);
    return store;
  };

  afterAll(async () => {
    const keys = await spare.keys(`${run}*`);
    if (keys.length) await spare.del(...keys);
    spare.disconnect();
    await Promise.all(stores.map((s) => s.onModuleDestroy()));
  });

  it('muchas peticiones simultáneas justo al arrancar cuentan todas, sin rechazos por la conexión', async () => {
    const store = newStore(); // recién creado: aún no conectó
    const results = await Promise.all(Array.from({ length: 25 }, () => store.hit(`${run}:race`, 30)));
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(results.every((r) => r.ttlSeconds > 0 && r.ttlSeconds <= 30)).toBe(true);
  });

  it('el contador va subiendo y el vencimiento se fija en el primer golpe', async () => {
    const store = newStore();
    const first = await store.hit(`${run}:basic`, 30);
    const second = await store.hit(`${run}:basic`, 30);
    expect(first.count).toBe(1);
    expect(second.count).toBe(2);
    expect(second.ttlSeconds).toBeLessThanOrEqual(first.ttlSeconds);
  });

  it('una llave que quedó sin vencimiento se repara y no bloquea para siempre', async () => {
    await spare.set(`${run}:sinttl`, '5'); // como si el proceso cayera entre INCR y EXPIRE
    expect(await spare.ttl(`${run}:sinttl`)).toBe(-1);
    const hit = await newStore().hit(`${run}:sinttl`, 30);
    expect(hit.count).toBe(6);
    expect(hit.ttlSeconds).toBe(30);
    expect(await spare.ttl(`${run}:sinttl`)).toBeGreaterThan(0);
  });

  it('al terminar la ventana el contador vuelve a empezar', async () => {
    const store = newStore();
    await store.hit(`${run}:ventana`, 1);
    await store.hit(`${run}:ventana`, 1);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect((await store.hit(`${run}:ventana`, 1)).count).toBe(1);
  });

  it('con Redis inalcanzable falla rápido en vez de colgarse (el limitador lo deja pasar)', async () => {
    const store = new RedisCounterStore('redis://127.0.0.1:1');
    stores.push(store);
    const started = Date.now();
    await expect(store.hit(`${run}:caido`, 30)).rejects.toBeDefined();
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
