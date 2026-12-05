import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * Arranca un Node aparte y compila con tsx: con la máquina cargada pasa de los 5 s por defecto.
 * El límite también va en el proceso hijo, porque Vitest no puede interrumpir una llamada síncrona.
 */
const LIMITE_MS = 30_000;

/**
 * Vitest simula la importación de paquetes CommonJS y ESM, así que no detecta un `import x from 'paquete'`
 * que Node real rechaza (web-push 4 no tiene `default`). Este caso carga el cliente con Node de verdad.
 */
describe('WebPushClient bajo Node real', () => {
  it('se importa y se construye con claves VAPID válidas', { timeout: LIMITE_MS }, () => {
    const script = `
      import * as webpush from 'web-push';
      const keys = webpush.generateVAPIDKeys();
      process.env.VAPID_PUBLIC_KEY = keys.publicKey;
      process.env.VAPID_PRIVATE_KEY = keys.privateKey;
      process.env.VAPID_SUBJECT = 'mailto:humo@example.com';
      const { WebPushClient } = await import('./src/modules/notifications/web-push.client.ts');
      console.log('enabled=' + new WebPushClient().enabled);
    `;
    const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: LIMITE_MS,
      env: {
        ...process.env,
        DATABASE_URL: 'postgresql://x:x@localhost:5433/x',
        JWT_ACCESS_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      },
    });
    expect(out).toContain('enabled=true');
  });
});
