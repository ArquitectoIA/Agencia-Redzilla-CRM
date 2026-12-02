import { fakeIdempotencyPrisma } from './idempotency-fake.helper-spec.js';
import { IDEMPOTENCY_TTL_MS, STALE_IN_PROGRESS_MS } from './idempotency.js';
import { IdempotencyService } from './idempotency.service.js';

function setup() {
  const { prisma, rows } = fakeIdempotencyPrisma();
  return { prisma, rows, service: new IdempotencyService(prisma as never) };
}
const begin = (s: IdempotencyService, key = 'clave-0001', hash = 'h1', apiKeyId = 'api-1', accountId = 'acc-1') =>
  s.begin(accountId, apiKeyId, key, hash);

describe('IdempotencyService (D9–D15)', () => {
  it('la primera vez deja ejecutar y anota la petición en curso con su vencimiento a 24 h', async () => {
    const { service, rows } = setup();
    const before = Date.now();
    const result = await begin(service);
    expect(result.kind).toBe('proceed');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accountId: 'acc-1', apiKeyId: 'api-1', key: 'clave-0001', requestHash: 'h1', state: 'IN_PROGRESS' });
    expect(Math.abs(rows[0].expiresAt.getTime() - (before + IDEMPOTENCY_TTL_MS))).toBeLessThan(5_000);
  });

  it('D9: repetir una petición ya completada devuelve el mismo estado y cuerpo, sin ejecutar', async () => {
    const { service } = setup();
    const first = await begin(service);
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(first.id, 201, { id: 'p1', name: 'Ana' });
    const again = await begin(service);
    expect(again).toEqual({ kind: 'replay', status: 201, body: { id: 'p1', name: 'Ana' } });
  });

  it('D10: la misma llave con otra huella es un choque, también si la primera aún está en curso', async () => {
    const { service } = setup();
    const first = await begin(service, 'clave-0001', 'h1');
    expect(await begin(service, 'clave-0001', 'h2')).toEqual({ kind: 'mismatch' });
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(first.id, 201, {});
    expect(await begin(service, 'clave-0001', 'h2')).toEqual({ kind: 'mismatch' });
  });

  it('D11: una petición en curso hace que la otra con la misma llave espere', async () => {
    const { service } = setup();
    expect((await begin(service)).kind).toBe('proceed');
    expect(await begin(service)).toEqual({ kind: 'in-progress' });
  });

  it('D11: dos llamadas simultáneas dejan ejecutar solo a una', async () => {
    const { service, rows } = setup();
    const results = await Promise.all(Array.from({ length: 8 }, () => begin(service)));
    expect(results.filter((r) => r.kind === 'proceed')).toHaveLength(1);
    expect(results.filter((r) => r.kind === 'in-progress')).toHaveLength(7);
    expect(rows).toHaveLength(1);
  });

  it('D12: al abortar se libera la llave y se puede reintentar', async () => {
    const { service, rows } = setup();
    const first = await begin(service);
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.abort(first.id);
    expect(rows).toHaveLength(0);
    expect((await begin(service)).kind).toBe('proceed');
  });

  it('abortar no borra una petición ya completada', async () => {
    const { service, rows } = setup();
    const first = await begin(service);
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(first.id, 201, { id: 'p1' });
    await service.abort(first.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe('COMPLETED');
  });

  it('D13: la misma cadena en otra llave de API no choca ni ve la respuesta de la primera', async () => {
    const { service } = setup();
    const a = await begin(service, 'clave-0001', 'h1', 'api-A');
    if (a.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(a.id, 201, { id: 'persona-de-A' });
    const b = await begin(service, 'clave-0001', 'h1', 'api-B');
    expect(b.kind).toBe('proceed');
    expect(JSON.stringify(b)).not.toContain('persona-de-A');
  });

  it('D14: una llave vencida se puede reutilizar, aunque la huella sea distinta', async () => {
    const { service, rows } = setup();
    const first = await begin(service, 'clave-0001', 'h1');
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(first.id, 201, { id: 'viejo' });
    rows[0].expiresAt = new Date(Date.now() - 1_000);
    const again = await begin(service, 'clave-0001', 'h2');
    expect(again.kind).toBe('proceed');
    expect(rows).toHaveLength(1);
    expect(rows[0].requestHash).toBe('h2');
  });

  it('D14: una petición en curso de más de 2 minutos se considera abandonada y se retoma', async () => {
    const { service, rows } = setup();
    await begin(service);
    rows[0].createdAt = new Date(Date.now() - STALE_IN_PROGRESS_MS - 1_000);
    const retaken = await begin(service);
    expect(retaken.kind).toBe('proceed');
    expect(rows).toHaveLength(1);
    expect(rows[0].createdAt.getTime()).toBeGreaterThan(Date.now() - 5_000);
  });

  it('una en curso de menos de 2 minutos no se retoma', async () => {
    const { service, rows } = setup();
    await begin(service);
    rows[0].createdAt = new Date(Date.now() - STALE_IN_PROGRESS_MS + 30_000);
    expect(await begin(service)).toEqual({ kind: 'in-progress' });
  });

  it('retomar una abandonada con varias llamadas simultáneas deja ejecutar solo a una', async () => {
    const { service, rows } = setup();
    await begin(service);
    rows[0].createdAt = new Date(Date.now() - STALE_IN_PROGRESS_MS - 1_000);
    const results = await Promise.all(Array.from({ length: 6 }, () => begin(service)));
    expect(results.filter((r) => r.kind === 'proceed')).toHaveLength(1);
  });

  it('completar guarda estado y cuerpo como JSON', async () => {
    const { service, rows } = setup();
    const first = await begin(service);
    if (first.kind !== 'proceed') throw new Error('esperaba proceed');
    await service.complete(first.id, 200, { id: 'p1', createdAt: new Date('2026-12-02T10:00:00Z') });
    expect(rows[0]).toMatchObject({ state: 'COMPLETED', responseStatus: 200 });
    expect(rows[0].responseBody).toEqual({ id: 'p1', createdAt: '2026-12-02T10:00:00.000Z' });
  });

  it('D15: la limpieza borra solo lo vencido', async () => {
    const { service, rows } = setup();
    await begin(service, 'clave-0001');
    await begin(service, 'clave-0002');
    rows[0].expiresAt = new Date(Date.now() - 1_000);
    await service.prune();
    expect(rows.map((r) => r.key)).toEqual(['clave-0002']);
  });

  it('un error distinto de clave duplicada se propaga y no se confunde con una repetición', async () => {
    const { service, prisma } = setup();
    prisma.apiIdempotencyKey.create.mockRejectedValueOnce(new Error('base caída'));
    await expect(begin(service)).rejects.toThrow('base caída');
  });
});
