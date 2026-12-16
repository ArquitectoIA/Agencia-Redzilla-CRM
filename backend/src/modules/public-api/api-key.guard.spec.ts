import { ForbiddenException, HttpException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ApiKeyGuard, REQUIRED_SCOPE } from './api-key.guard.js';
import { generateApiKey, parseApiKey } from './api-key.js';
import type { RateStatus } from './rate-limiter.js';

const PAST = new Date('2020-01-01T00:00:00Z');
const FUTURE = new Date('2999-01-01T00:00:00Z');

function setup(options: { scope?: string | undefined } = { scope: 'people:read' }) {
  const generated = generateApiKey();
  const row = {
    id: 'key-1',
    accountId: 'acc-1',
    prefix: generated.prefix,
    keyHash: generated.hash,
    scopes: ['people:read'],
    revokedAt: null as Date | null,
    expiresAt: null as Date | null,
    lastUsedAt: null as Date | null,
    account: { status: 'ACTIVE' as 'ACTIVE' | 'SUSPENDED', planVenceEl: null as Date | null },
  };
  const prisma = {
    apiKey: {
      findUnique: vi.fn(async ({ where }: { where: { prefix: string } }) => (where.prefix === row.prefix ? row : null)),
      update: vi.fn(async () => row),
    },
  };
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) => (key === REQUIRED_SCOPE ? options.scope : undefined));
  const rate = { status: { allowed: true, limit: 120, remaining: 119, resetSeconds: 60 } as RateStatus | null };
  const limiter = { check: vi.fn(async (_id: string) => rate.status) };
  const calls = { track: vi.fn() };
  const guard = new ApiKeyGuard(reflector, prisma as never, limiter as never, calls as never);

  const headers: Record<string, string> = {};
  const run = (authorization?: string) => {
    const req: { headers: Record<string, string | undefined>; apiKey?: unknown } = { headers: { authorization } };
    const res = { setHeader: (name: string, value: string | number) => void (headers[name] = String(value)) };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
    return TenantContext.open(async () => ({ ok: await guard.canActivate(ctx), req, scope: TenantContext.maybe(), headers }));
  };
  return { generated, row, prisma, run, rate, limiter, calls, headers };
}

describe('ApiKeyGuard', () => {
  it('B9: sin cabecera, mal formada o desconocida da 401 con el mismo mensaje', async () => {
    const { run, generated } = setup();
    const unknown = generateApiKey().key;
    const messages: string[] = [];
    for (const header of [undefined, 'Bearer ', 'Bearer basura', 'Basic abc', `Bearer ${unknown}`, 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.firma']) {
      await run(header).then(
        () => {
          throw new Error('debió fallar');
        },
        (e) => {
          expect(e).toBeInstanceOf(UnauthorizedException);
          messages.push((e as Error).message);
        },
      );
    }
    expect(new Set(messages).size).toBe(1);
    // el secreto bueno con prefijo ajeno tampoco entra
    const parsed = parseApiKey(generated.key)!;
    await expect(run(`Bearer rzk_${'0'.repeat(8)}_${parsed.secret}`)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('con prefijo correcto pero secreto equivocado da 401 y no actualiza el último uso', async () => {
    const { run, generated, prisma } = setup();
    const parsed = parseApiKey(generated.key)!;
    const wrongSecret = parsed.secret.slice(0, -1) + (parsed.secret.endsWith('a') ? 'b' : 'a');
    await expect(run(`Bearer rzk_${parsed.prefix}_${wrongSecret}`)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.apiKey.update).not.toHaveBeenCalled();
  });

  it('B10: revocada o vencida da 401', async () => {
    const revoked = setup();
    revoked.row.revokedAt = PAST;
    await expect(revoked.run(`Bearer ${revoked.generated.key}`)).rejects.toBeInstanceOf(UnauthorizedException);

    const expired = setup();
    expired.row.expiresAt = PAST;
    await expect(expired.run(`Bearer ${expired.generated.key}`)).rejects.toBeInstanceOf(UnauthorizedException);

    const notYet = setup();
    notYet.row.expiresAt = FUTURE;
    await expect(notYet.run(`Bearer ${notYet.generated.key}`)).resolves.toMatchObject({ ok: true });
  });

  it('B11: sin el permiso del recurso da 403', async () => {
    const { run, generated, row } = setup({ scope: 'people:read' });
    row.scopes = [];
    await expect(run(`Bearer ${generated.key}`)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('B12: cuenta suspendida da 403', async () => {
    const { run, generated, row } = setup();
    row.account.status = 'SUSPENDED';
    await expect(run(`Bearer ${generated.key}`)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('A4: cuenta vencida sin pago da 403 con su código, y al pagar (fecha nueva) vuelve a pasar', async () => {
    const { run, generated, row } = setup();
    row.account.planVenceEl = new Date(Date.now() - 1000);
    await expect(run(`Bearer ${generated.key}`)).rejects.toMatchObject({ response: { code: 'CUENTA_BLOQUEADA' } });
    row.account.planVenceEl = new Date(Date.now() + 86_400_000);
    await expect(run(`Bearer ${generated.key}`)).resolves.toBeTruthy();
  });

  it('con llave válida llena el contexto con la cuenta de la llave y rol de solo lectura', async () => {
    const { run, generated } = setup();
    const { ok, scope, req } = await run(`Bearer ${generated.key}`);
    expect(ok).toBe(true);
    expect(scope).toEqual({ userId: 'apikey:key-1', accountId: 'acc-1', role: 'VIEWER', isPlatformAdmin: false });
    expect(req.apiKey).toMatchObject({ id: 'key-1', accountId: 'acc-1' });
    expect(JSON.stringify(req.apiKey)).not.toContain(generated.hash);
  });

  it('B14: actualiza el último uso la primera vez y no más de una vez por minuto', async () => {
    const first = setup();
    await first.run(`Bearer ${first.generated.key}`);
    expect(first.prisma.apiKey.update).toHaveBeenCalledTimes(1);

    const recent = setup();
    recent.row.lastUsedAt = new Date(Date.now() - 10_000);
    await recent.run(`Bearer ${recent.generated.key}`);
    expect(recent.prisma.apiKey.update).not.toHaveBeenCalled();

    const stale = setup();
    stale.row.lastUsedAt = new Date(Date.now() - 120_000);
    await stale.run(`Bearer ${stale.generated.key}`);
    expect(stale.prisma.apiKey.update).toHaveBeenCalledTimes(1);
  });

  it('C2: una petición atendida lleva las cabeceras del límite', async () => {
    const { run, generated, rate } = setup();
    rate.status = { allowed: true, limit: 120, remaining: 7, resetSeconds: 42 };
    const { headers } = await run(`Bearer ${generated.key}`);
    expect(headers).toEqual({ 'X-RateLimit-Limit': '120', 'X-RateLimit-Remaining': '7', 'X-RateLimit-Reset': '42' });
  });

  it('C1: pasado el tope responde 429 con Retry-After y queda registrada', async () => {
    const { run, generated, rate, calls } = setup();
    rate.status = { allowed: false, limit: 120, remaining: 0, resetSeconds: 33 };
    const error = await run(`Bearer ${generated.key}`).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as Error).message).toContain('33');
    expect(calls.track).toHaveBeenCalledTimes(1);
  });

  it('C1: el 429 lleva Retry-After y las cabeceras del límite en la respuesta', async () => {
    const { run, generated, rate, headers } = setup();
    rate.status = { allowed: false, limit: 120, remaining: 0, resetSeconds: 33 };
    await expect(run(`Bearer ${generated.key}`)).rejects.toBeInstanceOf(HttpException);
    expect(headers).toEqual({
      'X-RateLimit-Limit': '120',
      'X-RateLimit-Remaining': '0',
      'X-RateLimit-Reset': '33',
      'Retry-After': '33',
    });
  });

  it('C3/C6: el contador se consulta con el id de la llave', async () => {
    const { run, generated, limiter } = setup();
    await run(`Bearer ${generated.key}`);
    expect(limiter.check).toHaveBeenCalledWith('key-1');
  });

  it('C6: si el contador no está disponible (null) la petición pasa sin cabeceras de límite', async () => {
    const { run, generated, rate } = setup();
    rate.status = null;
    const { ok, headers } = await run(`Bearer ${generated.key}`);
    expect(ok).toBe(true);
    expect(headers).toEqual({});
  });

  it('C4: lo que se rechaza antes de atender no consume cupo', async () => {
    const invalid = setup();
    await invalid.run('Bearer basura').catch(() => undefined);
    await invalid.run(`Bearer rzk_${'0'.repeat(8)}_${'a'.repeat(43)}`).catch(() => undefined);

    const revoked = setup();
    revoked.row.revokedAt = PAST;
    await revoked.run(`Bearer ${revoked.generated.key}`).catch(() => undefined);

    const expired = setup();
    expired.row.expiresAt = PAST;
    await expired.run(`Bearer ${expired.generated.key}`).catch(() => undefined);

    const noScope = setup();
    noScope.row.scopes = [];
    await noScope.run(`Bearer ${noScope.generated.key}`).catch(() => undefined);

    const suspended = setup();
    suspended.row.account.status = 'SUSPENDED';
    await suspended.run(`Bearer ${suspended.generated.key}`).catch(() => undefined);

    for (const s of [invalid, revoked, expired, noScope, suspended]) expect(s.limiter.check).not.toHaveBeenCalled();
  });

  it('C8: se registra la llamada de una llave válida, aunque termine en 403, y no la de una inválida o revocada', async () => {
    const ok = setup();
    await ok.run(`Bearer ${ok.generated.key}`);
    expect(ok.calls.track).toHaveBeenCalledWith(expect.anything(), expect.anything(), { accountId: 'acc-1', apiKeyId: 'key-1' });

    const noScope = setup();
    noScope.row.scopes = [];
    await noScope.run(`Bearer ${noScope.generated.key}`).catch(() => undefined);
    expect(noScope.calls.track).toHaveBeenCalledTimes(1);

    const revoked = setup();
    revoked.row.revokedAt = PAST;
    await revoked.run(`Bearer ${revoked.generated.key}`).catch(() => undefined);
    const invalid = setup();
    await invalid.run('Bearer basura').catch(() => undefined);
    expect(revoked.calls.track).not.toHaveBeenCalled();
    expect(invalid.calls.track).not.toHaveBeenCalled();
  });

  it('un fallo al guardar el último uso no tumba la petición', async () => {
    const { run, generated, prisma } = setup();
    prisma.apiKey.update.mockRejectedValueOnce(new Error('base caída'));
    await expect(run(`Bearer ${generated.key}`)).resolves.toMatchObject({ ok: true });
  });
});
