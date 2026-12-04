import { HttpException } from '@nestjs/common';
import { UploadGate } from './upload-gate.js';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Tope de subidas a la vez', () => {
  it('deja pasar hasta el tope y rechaza con 429 la siguiente', async () => {
    const gate = new UploadGate(2);
    let liberar: () => void = () => undefined;
    const bloqueo = new Promise<void>((r) => (liberar = r));
    const a = gate.limit(() => bloqueo);
    const b = gate.limit(() => bloqueo);
    await expect(gate.limit(async () => 'c')).rejects.toMatchObject({ status: 429 });
    await expect(gate.limit(async () => 'c')).rejects.toBeInstanceOf(HttpException);
    liberar();
    await Promise.all([a, b]);
    // Al terminar, vuelve a haber lugar.
    await expect(gate.limit(async () => 'ok')).resolves.toBe('ok');
  });

  it('libera el lugar también cuando la subida falla', async () => {
    const gate = new UploadGate(1);
    await expect(gate.limit(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(gate.limit(async () => 'ok')).resolves.toBe('ok');
  });
});

describe('Una cosa a la vez por clave', () => {
  it('dos trabajos con la misma clave no se mezclan: el segundo espera al primero', async () => {
    const gate = new UploadGate();
    const orden: string[] = [];
    const a = gate.exclusive('acc-1', async () => {
      orden.push('a-inicio');
      await espera(30);
      orden.push('a-fin');
    });
    const b = gate.exclusive('acc-1', async () => {
      orden.push('b-inicio');
      orden.push('b-fin');
    });
    await Promise.all([a, b]);
    expect(orden).toEqual(['a-inicio', 'a-fin', 'b-inicio', 'b-fin']);
  });

  it('claves distintas sí van en paralelo', async () => {
    const gate = new UploadGate();
    const orden: string[] = [];
    const a = gate.exclusive('acc-1', async () => {
      orden.push('a-inicio');
      await espera(30);
      orden.push('a-fin');
    });
    const b = gate.exclusive('acc-2', async () => {
      orden.push('b');
    });
    await Promise.all([a, b]);
    expect(orden).toEqual(['a-inicio', 'b', 'a-fin']);
  });

  it('si un trabajo falla, el siguiente igual corre, y se devuelve su resultado', async () => {
    const gate = new UploadGate();
    const a = gate.exclusive('k', async () => Promise.reject(new Error('falló')));
    const b = gate.exclusive('k', async () => 'listo');
    await expect(a).rejects.toThrow('falló');
    await expect(b).resolves.toBe('listo');
  });

  it('no deja claves colgadas cuando todo terminó', async () => {
    const gate = new UploadGate();
    await gate.exclusive('k', async () => 1);
    expect(gate.clavesActivas()).toBe(0);
  });
});
