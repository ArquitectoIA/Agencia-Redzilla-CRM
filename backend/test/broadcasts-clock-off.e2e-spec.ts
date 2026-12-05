/**
 * El reloj automático de difusiones está apagado en las pruebas e2e (`BROADCASTS_CLOCK_ENABLED=false` en
 * `vitest.config.e2e.ts`): ninguna `AppModule` recorre las cuentas de la base compartida cada minuto; el reloj solo corre
 * cuando una prueba llama a `runDue`. Aquí solo se comprueba eso.
 */
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { env } from '../src/config/env.js';
import { BroadcastClockService } from '../src/modules/broadcasts/clock.service.js';
import { BroadcastCountersService } from '../src/modules/broadcasts/counters.service.js';

describe('Reloj de difusiones apagado en las pruebas e2e', () => {
  it('la configuración de las pruebas lo apaga, y `tick` y el recuento de cada hora no hacen nada', async () => {
    // Primero la comprobación: si la configuración no lo apaga, la prueba para aquí y no llega a tocar ninguna cuenta.
    expect(env().BROADCASTS_CLOCK_ENABLED).toBe(false);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    try {
      const clock = app.get(BroadcastClockService);
      const counters = app.get(BroadcastCountersService);
      const runDue = vi.spyOn(clock, 'runDue');
      const recount = vi.spyOn(counters, 'recountRecent');
      await clock.tick();
      await counters.recountHourly();
      expect(runDue).not.toHaveBeenCalled();
      expect(recount).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  }, 60_000);
});
