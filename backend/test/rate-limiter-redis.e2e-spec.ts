/**
 * Ventana deslizante contra Redis real (PR 2). Requiere Redis de docker-compose.
 * Es aquí donde se prueba el algoritmo: el limitador solo traduce su respuesta.
 */
import { Redis } from 'ioredis';
import { env } from '../src/config/env.js';
import { RedisWindowStore } from '../src/modules/public-api/rate-limiter.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('RedisWindowStore: ventana deslizante (Redis real)', () => {
  const stores: RedisWindowStore[] = [];
  const spare = new Redis(env().REDIS_URL);
  const run = `e2e:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const newStore = () => {
    const store = new RedisWindowStore(env().REDIS_URL);
    stores.push(store);
    return store;
  };

  afterAll(async () => {
    const keys = await spare.keys(`${run}*`);
    if (keys.length) await spare.del(...keys);
    spare.disconnect();
    await Promise.all(stores.map((s) => s.onModuleDestroy()));
  });

  it('acepta hasta el tope y rechaza la siguiente, con el tiempo hasta que se libere un cupo', async () => {
    const store = newStore();
    const key = `${run}:tope`;
    const taken = [];
    for (let i = 0; i < 3; i++) taken.push(await store.take(key, 3, 5_000));
    expect(taken.map((t) => [t.allowed, t.count])).toEqual([
      [true, 1],
      [true, 2],
      [true, 3],
    ]);
    const blocked = await store.take(key, 3, 5_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.count).toBe(3); // nunca pasa del tope
    expect(blocked.resetMs).toBeGreaterThan(0);
    expect(blocked.resetMs).toBeLessThanOrEqual(5_000);
  });

  it('las rechazadas no se anotan: seguir golpeando no extiende el bloqueo ni crece la memoria', async () => {
    const store = newStore();
    const key = `${run}:sinextender`;
    await store.take(key, 2, 1_500);
    await store.take(key, 2, 1_500);
    for (let i = 0; i < 30; i++) expect((await store.take(key, 2, 1_500)).allowed).toBe(false);
    expect(await spare.zcard(key)).toBe(2);
    await sleep(1_700);
    expect((await store.take(key, 2, 1_500)).allowed).toBe(true);
  });

  it('sin ráfaga doble: el cupo se libera de a poco, no de golpe al cambiar de ventana', async () => {
    const store = newStore();
    const key = `${run}:gradual`;
    await store.take(key, 3, 2_000); // t = 0
    await sleep(1_000);
    await store.take(key, 3, 2_000); // t = 1,0 s
    await store.take(key, 3, 2_000); // t = 1,0 s  → lleno
    await sleep(1_200); // t = 2,2 s: salió solo la primera
    const one = await store.take(key, 3, 2_000);
    const two = await store.take(key, 3, 2_000);
    expect(one.allowed).toBe(true);
    // Una ventana fija anclada en t = 0 ya habría reiniciado y aceptaría las 3; la deslizante no,
    // porque las otras dos todavía están dentro de los últimos 2 s.
    expect(two.allowed).toBe(false);
  });

  it('es atómica: peticiones simultáneas nunca aceptan más que el tope', async () => {
    const store = newStore();
    const results = await Promise.all(Array.from({ length: 60 }, () => store.take(`${run}:atomica`, 10, 10_000)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    expect(Math.max(...results.map((r) => r.count))).toBe(10);
  });

  it('muchas peticiones simultáneas justo al arrancar no fallan por la conexión', async () => {
    const store = newStore(); // recién creado: aún no conectó
    const results = await Promise.all(Array.from({ length: 25 }, () => store.take(`${run}:arranque`, 25, 10_000)));
    expect(results.every((r) => r.allowed)).toBe(true);
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it('cada llave tiene su propia ventana', async () => {
    const store = newStore();
    await store.take(`${run}:a`, 1, 10_000);
    expect((await store.take(`${run}:a`, 1, 10_000)).allowed).toBe(false);
    expect((await store.take(`${run}:b`, 1, 10_000)).allowed).toBe(true);
  });

  it('la llave de Redis se borra sola al terminar la ventana', async () => {
    const store = newStore();
    const key = `${run}:expira`;
    await store.take(key, 5, 800);
    expect(await spare.exists(key)).toBe(1);
    await sleep(1_100);
    expect(await spare.exists(key)).toBe(0);
  });

  it('con Redis inalcanzable falla rápido en vez de colgarse (el limitador lo deja pasar)', async () => {
    const store = new RedisWindowStore('redis://127.0.0.1:1');
    stores.push(store);
    const started = Date.now();
    await expect(store.take(`${run}:caido`, 5, 10_000)).rejects.toBeDefined();
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
