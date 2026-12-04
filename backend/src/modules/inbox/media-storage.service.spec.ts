import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MediaStorageService } from './media-storage.service.js';

/** Los archivos de cada cuenta viven en su propia carpeta privada del disco; nadie llega a los de otra cuenta. */
describe('Almacenamiento de archivos en disco', () => {
  let dir: string;
  let storage: MediaStorageService;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'redzy-media-'));
    storage = new MediaStorageService(dir);
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('guarda un archivo y lo devuelve igual con su referencia', async () => {
    const ref = await storage.save('acc-1', Uint8Array.from([1, 2, 3]));
    expect(ref.startsWith('acc-1/')).toBe(true);
    expect([...(await storage.read('acc-1', ref))]).toEqual([1, 2, 3]);
  });

  it('cada archivo recibe una referencia distinta', async () => {
    const a = await storage.save('acc-1', Uint8Array.from([1]));
    const b = await storage.save('acc-1', Uint8Array.from([1]));
    expect(a).not.toBe(b);
  });

  it('una cuenta no puede leer el archivo de otra', async () => {
    const ref = await storage.save('acc-1', Uint8Array.from([9]));
    await expect(storage.read('acc-2', ref)).rejects.toThrow('no existe');
  });

  it('rechaza referencias que intentan salir de la carpeta', async () => {
    for (const ref of ['acc-1/../../secreto', '../acc-1/x', 'acc-1/a/b', '/etc/passwd', 'acc-1/..']) {
      await expect(storage.read('acc-1', ref), ref).rejects.toThrow('no existe');
    }
  });

  it('un identificador de cuenta con rutas no se acepta al guardar', async () => {
    await expect(storage.save('../x', Uint8Array.from([1]))).rejects.toThrow();
    await expect(storage.save('a/b', Uint8Array.from([1]))).rejects.toThrow();
  });

  it('borrar quita el archivo y repetirlo no falla', async () => {
    const ref = await storage.save('acc-1', Uint8Array.from([1]));
    await storage.remove('acc-1', ref);
    expect(await readdir(join(dir, 'acc-1'))).toEqual([]);
    await expect(storage.remove('acc-1', ref)).resolves.toBeUndefined();
    await expect(storage.read('acc-1', ref)).rejects.toThrow('no existe');
  });

  it('borrar con la referencia de otra cuenta no toca nada', async () => {
    const ref = await storage.save('acc-1', Uint8Array.from([1]));
    await storage.remove('acc-2', ref);
    expect([...(await storage.read('acc-1', ref))]).toEqual([1]);
  });
});
