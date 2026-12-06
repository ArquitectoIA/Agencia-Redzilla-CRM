import { randomBytes } from 'node:crypto';

/** Un nombre de cola único (solo minúsculas, números y guiones: lo que acepta `BROADCASTS_QUEUE_NAME`). */
export const uniqueQueueName = (label = 'e2e') => `broadcasts-e2e-${label}-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
