import { TenantContext } from '../../common/context/tenant-context.js';
import { GUARDS_METADATA, INTERCEPTORS_METADATA } from '@nestjs/common/constants.js';
import { AccountGuard } from '../../common/guards/account.guard.js';
import { CanSendBroadcastsGuard, ImportsController } from './imports.controller.js';
import { ImportRateLimiter, ImportReadGuard, IMPORT_RATE_PER_MINUTE, MAX_PENDING_IMPORTS } from './import-rate.js';

const scope = { userId: 'u1', accountId: 'acc-1', role: 'MANAGER' as const, isPlatformAdmin: false };
const as = <T>(fn: () => Promise<T>) => TenantContext.run(scope, fn);

describe('valores de contrato del ritmo y de las cargas pendientes (con literales)', () => {
  it('10 peticiones por minuto por persona y 20 cargas sin confirmar por persona', () => {
    expect(IMPORT_RATE_PER_MINUTE).toBe(10);
    expect(MAX_PENDING_IMPORTS).toBe(20);
  });
});

describe('ImportRateLimiter', () => {
  it('deja pasar hasta el tope y rechaza la siguiente con 429 y cuánto esperar', async () => {
    const store = { take: vi.fn(async () => ({ allowed: false, count: IMPORT_RATE_PER_MINUTE, resetMs: 12_300 })) };
    const rate = new ImportRateLimiter(store);
    await expect(as(() => rate.hit('read'))).rejects.toMatchObject({ status: 429, response: { code: 'IMPORT_RATE_LIMITED', retryAfterSeconds: 13 } });
    expect(store.take).toHaveBeenCalledWith('redzy:ratelimit:import:read:acc-1:u1', 10, 60_000); // contrato: 10 por minuto por persona
  });

  it('lectura y confirmación llevan llaves distintas (cuentan aparte)', async () => {
    const store = { take: vi.fn(async () => ({ allowed: true, count: 1, resetMs: 1000 })) };
    const rate = new ImportRateLimiter(store);
    await as(() => rate.hit('read'));
    await as(() => rate.hit('confirm'));
    expect(store.take.mock.calls.map((c) => c[0] as string)).toEqual(['redzy:ratelimit:import:read:acc-1:u1', 'redzy:ratelimit:import:confirm:acc-1:u1']);
  });

  it('falla CERRADO: si el contador no responde, la petición se rechaza con 503 y un mensaje claro', async () => {
    const store = { take: vi.fn(async () => Promise.reject(new Error('ECONNREFUSED redis://clave@host'))) };
    const rate = new ImportRateLimiter(store);
    const warn = vi.spyOn((rate as unknown as { logger: { warn: (m: string) => void } }).logger, 'warn').mockImplementation(() => undefined);
    await expect(as(() => rate.hit('read'))).rejects.toMatchObject({ status: 503, response: { code: 'IMPORT_RATE_UNAVAILABLE' } });
    expect(String(warn.mock.calls[0][0])).not.toContain('clave');
  });
});

describe('ImportReadGuard', () => {
  it('cuenta el ritmo y mira el tope de cargas sin terminar antes de dejar pasar', async () => {
    const rate = { hit: vi.fn(async () => undefined) };
    const imports = { assertRoomForNew: vi.fn(async () => undefined) };
    await expect(new ImportReadGuard(rate as never, imports as never).canActivate({} as never)).resolves.toBe(true);
    expect(rate.hit).toHaveBeenCalledWith('read');
    expect(imports.assertRoomForNew).toHaveBeenCalled();
  });

  it('si el ritmo se pasó, no llega a mirar nada más', async () => {
    const rate = { hit: vi.fn(async () => Promise.reject(new Error('429'))) };
    const imports = { assertRoomForNew: vi.fn() };
    await expect(new ImportReadGuard(rate as never, imports as never).canActivate({} as never)).rejects.toThrow('429');
    expect(imports.assertRoomForNew).not.toHaveBeenCalled();
  });
});

describe('ImportsController: orden de los guardas', () => {
  it('la cuenta, el permiso y el ritmo se deciden antes de recibir el archivo (guardas antes que el interceptor de la subida)', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, ImportsController.prototype.read) as unknown[];
    expect(guards).toEqual([AccountGuard, CanSendBroadcastsGuard, ImportReadGuard]);
    expect(Reflect.getMetadata(INTERCEPTORS_METADATA, ImportsController.prototype.read)).toHaveLength(1); // el de multer, que corre después de los guardas
  });
});
