import { Limiter, Pacer } from './engine.limits.js';
import { DEFAULT_ENGINE_OPTIONS } from './engine.constants.js';

/**
 * Piezas puras del motor (T10, R13, R35): el tope de envíos a la vez y el ritmo. Lo que toca la base real
 * (reclamo, cierres, 300 mensajes, chat) está en `test/broadcasts-engine.e2e-spec.ts`.
 */
describe('Limiter: tope de envíos a la vez', () => {
  it('nunca hay más de `max` tareas a la vez y todas terminan', async () => {
    const limiter = new Limiter(3);
    let now = 0;
    let peak = 0;
    const tareas = Array.from({ length: 20 }, () =>
      limiter.run(async () => {
        peak = Math.max(peak, ++now);
        await new Promise((r) => setTimeout(r, 5));
        now--;
      }),
    );
    await Promise.all(tareas);
    expect(peak).toBe(3);
    expect(now).toBe(0);
  });

  it('una tarea que falla libera su sitio', async () => {
    const limiter = new Limiter(1);
    await expect(limiter.run(async () => { throw new Error('x'); })).rejects.toThrow('x');
    await expect(limiter.run(async () => 'ok')).resolves.toBe('ok');
  });

  it('rechaza un tope menor que 1', () => {
    expect(() => new Limiter(0)).toThrow();
  });
});

describe('Pacer: ritmo de envíos por segundo', () => {
  it('con 50 por segundo, 11 turnos seguidos tardan al menos 200 ms (un turno cada 20 ms)', async () => {
    const pacer = new Pacer(50);
    const t0 = Date.now();
    await Promise.all(Array.from({ length: 11 }, () => pacer.wait()));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);
  });

  it('el primer turno no espera', async () => {
    const pacer = new Pacer(1);
    const t0 = Date.now();
    await pacer.wait();
    expect(Date.now() - t0).toBeLessThan(100);
  });

  it('rechaza un ritmo que no sea positivo', () => {
    expect(() => new Pacer(0)).toThrow();
  });
});

describe('valores por defecto del motor', () => {
  it('el ritmo queda por debajo del que Meta documenta por número (80 por segundo)', () => {
    expect(DEFAULT_ENGINE_OPTIONS.sendsPerSecond).toBeLessThanOrEqual(80);
    expect(DEFAULT_ENGINE_OPTIONS.sendsPerSecond).toBeGreaterThan(0);
  });

  it('los envíos a la vez caben en el grupo de conexiones con holgura para el chat', () => {
    expect(DEFAULT_ENGINE_OPTIONS.sendConcurrency).toBeLessThanOrEqual(10);
  });
});
