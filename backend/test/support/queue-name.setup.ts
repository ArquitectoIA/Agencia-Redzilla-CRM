/**
 * Se ejecuta antes de cada archivo e2e (`setupFiles`): fija una cola de difusiones propia y única por archivo, para que ningún
 * proceso que comparta Redis (otra corrida, otro desarrollador) recoja los trabajos de esta prueba ni ella los de otro. Al
 * terminar el archivo vacía solo esa cola (nunca todo Redis). Un archivo puede fijar su propio nombre antes con `vi.hoisted`.
 */
import 'dotenv/config';
import { Queue } from 'bullmq';
import { uniqueQueueName } from './queue-name.js';

process.env.BROADCASTS_QUEUE_NAME = uniqueQueueName();

afterAll(async () => {
  const name = process.env.BROADCASTS_QUEUE_NAME;
  if (!name || !name.startsWith('broadcasts-e2e-')) return;
  const queue = new Queue(name, { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6380' }, prefix: 'redzy' });
  try {
    await queue.obliterate({ force: true });
  } catch {
    // la cola puede no existir si el archivo no llegó a levantar la app
  } finally {
    await queue.close().catch(() => undefined);
  }
}, 30_000);
