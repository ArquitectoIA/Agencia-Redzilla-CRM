import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { env } from '../../config/env.js';

/** Solo para pruebas: otra carpeta en lugar de MEDIA_DIR. */
export const MEDIA_ROOT = Symbol('MEDIA_ROOT');

const SOLO_SEGURO = /^[A-Za-z0-9_-]+$/;

/**
 * Archivos de las conversaciones en el disco del servidor (decisión D3). Cada cuenta tiene su carpeta y cada archivo un
 * nombre generado aquí: quien sube nunca elige la ruta. La referencia es `cuenta/identificador`.
 */
@Injectable()
export class MediaStorageService {
  private readonly root: string;

  constructor(@Optional() @Inject(MEDIA_ROOT) root?: string) {
    this.root = resolve(root ?? env().MEDIA_DIR);
  }

  async save(accountId: string, data: Uint8Array): Promise<string> {
    if (!SOLO_SEGURO.test(accountId)) throw new Error('Cuenta no válida para guardar archivos');
    const id = randomUUID();
    await mkdir(join(this.root, accountId), { recursive: true });
    await writeFile(join(this.root, accountId, id), data, { flag: 'wx' });
    return `${accountId}/${id}`;
  }

  async read(accountId: string, ref: string): Promise<Uint8Array> {
    const path = this.pathOf(accountId, ref);
    try {
      return new Uint8Array(await readFile(path));
    } catch {
      throw new NotFoundException('El archivo no existe');
    }
  }

  async remove(accountId: string, ref: string): Promise<void> {
    let path: string;
    try {
      path = this.pathOf(accountId, ref);
    } catch {
      return;
    }
    await rm(path, { force: true });
  }

  /** La referencia tiene que ser de esta cuenta y de la forma exacta que se genera aquí; si no, el archivo «no existe». */
  private pathOf(accountId: string, ref: string): string {
    const [cuenta, id, ...resto] = ref.split('/');
    if (resto.length || cuenta !== accountId || !id || !SOLO_SEGURO.test(cuenta) || !SOLO_SEGURO.test(id)) {
      throw new NotFoundException('El archivo no existe');
    }
    return join(this.root, cuenta, id);
  }
}
