import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * El compose de producción le pasa al backend sus variables una por una. Una variable que `env.ts` lee pero que
 * el compose no reenvía nunca llega al contenedor: la función queda apagada sin ningún error. Así pasó con los
 * avisos push, y esta prueba lo impide para las claves VAPID.
 */
const root = resolve(import.meta.dirname, '../../..');
const VAPID = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const;

/** El bloque `redzilla-backend:` del compose, hasta el siguiente servicio. */
function backendService(): string {
  const lines = readFileSync(resolve(root, 'docker-compose.prod.yml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => /^ {2}redzilla-backend:\s*$/.test(l));
  expect(start, 'no se encontró el servicio redzilla-backend en docker-compose.prod.yml').toBeGreaterThanOrEqual(0);
  const end = lines.findIndex((l, i) => i > start && /^ {2}\S/.test(l));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

describe('despliegue de producción: avisos push', () => {
  it.each(VAPID)('el compose reenvía %s al backend (vacía por defecto, para que los avisos sean opcionales)', (name) => {
    expect(backendService()).toMatch(new RegExp(`^\\s+${name}: \\$\\{${name}:-\\}\\s*$`, 'm'));
  });

  it.each(VAPID)('el ejemplo de entorno de producción documenta %s', (name) => {
    const example = readFileSync(resolve(root, 'deploy/.env.production.example'), 'utf8');
    expect(example).toMatch(new RegExp(`^${name}=`, 'm'));
  });
});

describe('despliegue de producción: cobro con Bold (A3)', () => {
  it('el compose reenvía BOLD_SECRET_KEY y exige definirla (falla cerrado)', () => {
    expect(backendService()).toMatch(/^\s+BOLD_SECRET_KEY: \$\{BOLD_SECRET_KEY:\?define BOLD_SECRET_KEY\}\s*$/m);
  });
  it('el compose reenvía BOLD_IDENTITY_KEY y deja el modo de pruebas apagado', () => {
    expect(backendService()).toMatch(/^\s+BOLD_IDENTITY_KEY: \$\{BOLD_IDENTITY_KEY:-\}\s*$/m);
    expect(backendService()).toMatch(/^\s+BOLD_SANDBOX: "false"\s*$/m);
  });
  it.each(['BOLD_IDENTITY_KEY', 'BOLD_SECRET_KEY'])('el ejemplo de entorno de producción documenta %s', (name) => {
    expect(readFileSync(resolve(root, 'deploy/.env.production.example'), 'utf8')).toMatch(new RegExp(`^${name}=`, 'm'));
  });
});
