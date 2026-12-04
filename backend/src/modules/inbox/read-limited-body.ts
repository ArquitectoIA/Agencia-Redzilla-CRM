import type { Readable } from 'node:stream';
import { PayloadTooLargeException } from '@nestjs/common';

/** Lee todo el cuerpo de una petición, pero se detiene (y la corta) apenas pasa del tope: nunca guarda de más en memoria. */
export async function readLimitedBody(stream: Readable, maxBytes: number): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of stream) {
    const buf = Buffer.isBuffer(parte) ? parte : Buffer.from(parte as Uint8Array);
    total += buf.byteLength;
    if (total > maxBytes) {
      stream.destroy();
      throw new PayloadTooLargeException(`El archivo pesa demasiado: el máximo para este tipo es ${Math.floor(maxBytes / (1024 * 1024))} MB`);
    }
    partes.push(buf);
  }
  return new Uint8Array(Buffer.concat(partes));
}
