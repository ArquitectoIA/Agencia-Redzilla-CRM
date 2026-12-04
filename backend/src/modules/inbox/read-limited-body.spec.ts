import { Readable } from 'node:stream';
import { PayloadTooLargeException } from '@nestjs/common';
import { readLimitedBody } from './read-limited-body.js';

describe('Leer el cuerpo de una subida con tope', () => {
  const stream = (...partes: number[][]) => Readable.from(partes.map((p) => Buffer.from(p)));

  it('junta las partes en un solo archivo', async () => {
    const data = await readLimitedBody(stream([1, 2], [3], [4, 5]), 10);
    expect([...data]).toEqual([1, 2, 3, 4, 5]);
  });

  it('acepta justo el tope', async () => {
    expect((await readLimitedBody(stream([1, 2, 3]), 3)).byteLength).toBe(3);
  });

  it('corta en cuanto se pasa del tope, sin seguir leyendo', async () => {
    const lector = stream([1, 2], [3, 4], [5, 6]);
    await expect(readLimitedBody(lector, 3)).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(lector.destroyed).toBe(true);
  });

  it('un cuerpo vacío da cero bytes', async () => {
    expect((await readLimitedBody(stream(), 5)).byteLength).toBe(0);
  });
});
