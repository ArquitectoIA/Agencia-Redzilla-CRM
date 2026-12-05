/**
 * C1: todo e2e que levanta `AppModule` usa una cola de difusiones PROPIA y única por archivo (la pone `test/support/queue-name.setup.ts`
 * antes de cargar el archivo), para no recoger trabajos de otro proceso que comparta Redis. Si alguien quita ese archivo de
 * `setupFiles`, el nombre vuelve a ser el de producción (`broadcasts`) y esto falla.
 */
import 'dotenv/config';
import { env } from '../src/config/env.js';
import { BROADCASTS_QUEUE } from '../src/modules/broadcasts/engine.constants.js';
import { uniqueQueueName } from './support/queue-name.js';

describe('Cola de difusiones de las pruebas e2e (C1)', () => {
  it('cada archivo recibe un nombre propio, distinto del de producción y del chat, y la app lo usa', () => {
    expect(process.env.BROADCASTS_QUEUE_NAME).toMatch(/^broadcasts-e2e-[a-z0-9-]+$/);
    expect(process.env.BROADCASTS_QUEUE_NAME).not.toBe('broadcasts');
    expect(env().BROADCASTS_QUEUE_NAME).toBe(process.env.BROADCASTS_QUEUE_NAME);
    expect(BROADCASTS_QUEUE).toBe(process.env.BROADCASTS_QUEUE_NAME);
  });

  it('el ayudante da un nombre distinto cada vez y siempre válido para la configuración', () => {
    const names = new Set(Array.from({ length: 50 }, () => uniqueQueueName('x')));
    expect(names.size).toBe(50);
    for (const n of names) expect(n).toMatch(/^[a-z0-9-]+$/);
  });
});
