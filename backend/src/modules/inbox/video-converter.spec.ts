import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { argsDeCompresion, comprimirVideo, tasaDeVideo } from './video-converter.js';

const MB = 1024 * 1024;
/** Un mp4 de mentira: lo único que se mira es la marca «ftyp» al principio. */
const mp4 = (bytes: number) => {
  const b = new Uint8Array(bytes);
  b.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
  return b;
};

describe('tasaDeVideo (cuánto se le puede dar a la imagen para que el video quepa)', () => {
  it('reparte el peso objetivo entre la duración y descuenta el audio', () => {
    // 60 s en 14 MB: 14*1024*1024*8/60 ≈ 1.957 Mbps en total, menos 64 kbps de audio.
    expect(tasaDeVideo(60, 14 * MB)).toBe(Math.floor((14 * MB * 8) / 60) - 64_000);
  });
  it('si el video es tan largo que no queda nada para la imagen, no se puede', () => {
    expect(tasaDeVideo(3 * 3600, 14 * MB)).toBeNull();
  });
  it('una duración que no es un número válido no se puede', () => {
    expect(tasaDeVideo(0, 14 * MB)).toBeNull();
    expect(tasaDeVideo(Number.NaN, 14 * MB)).toBeNull();
  });
});

describe('argsDeCompresion', () => {
  const args = argsDeCompresion('/t/in', '/t/out.mp4', 800_000);
  const despues = (flag: string) => args[args.indexOf(flag) + 1];
  it('solo abre archivos locales, fuerza el lector de mp4/mov y no lee del teclado', () => {
    expect(despues('-protocol_whitelist')).toBe('file');
    expect(args).toContain('-nostdin');
    expect(args[args.indexOf('-f') + 1]).toBe('mov');
    expect(despues('-i')).toBe('/t/in');
    expect(args.at(-1)).toBe('/t/out.mp4');
  });
  it('fija la tasa, quita metadatos, deja el audio opcional y pone el índice al principio', () => {
    expect(despues('-b:v')).toBe('800000');
    expect(despues('-maxrate')).toBe('960000');
    expect(despues('-map_metadata')).toBe('-1');
    expect(args).toContain('0:a:0?');
    expect(despues('-movflags')).toBe('+faststart');
  });
  it('limita la memoria y los hilos de ffmpeg para un video que viene de fuera', () => {
    expect(despues('-max_alloc')).toBe(String(512 * MB));
    expect(args.filter((a) => a === '-threads')).toHaveLength(2);
    expect(despues('-threads')).toBe('2');
  });
  it('usa tres escalones de resolución: 1280, 854 y 640, con sus límites exactos', () => {
    const ancho = (tasa: number) => {
      const a = argsDeCompresion('/i', '/o', tasa);
      return a[a.indexOf('-vf') + 1];
    };
    expect(ancho(800_000)).toContain('1280');
    expect(ancho(799_999)).toContain('854');
    expect(ancho(300_000)).toContain('854');
    expect(ancho(299_999)).toContain('640');
  });
  it('baja la resolución cuando hay poca tasa', () => {
    expect(despues('-vf')).toContain('1280');
    expect(argsDeCompresion('/i', '/o', 200_000)[argsDeCompresion('/i', '/o', 200_000).indexOf('-vf') + 1]).toContain('640');
  });
  it('corta el archivo si pasa del tope duro, para no llenar el disco', () => {
    expect(Number(despues('-fs'))).toBeGreaterThan(16 * MB);
  });
});

describe('comprimirVideo', () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });
  const conCarpeta = async () => (dir = await mkdtemp(join(tmpdir(), 'redzy-video-test-')));

  /** ffprobe devuelve la duración; ffmpeg escribe el archivo de salida (último argumento). */
  const falso = (salidaBytes: number, duracion = '120.5\n') =>
    vi.fn(async (ruta: string, args: string[]) => {
      if (ruta.includes('ffprobe')) return new TextEncoder().encode(duracion);
      await writeFile(args.at(-1)!, mp4(salidaBytes));
      return new Uint8Array();
    });

  it('devuelve el video comprimido y no deja archivos sueltos', async () => {
    const d = await conCarpeta();
    const ejecutar = falso(10 * MB);
    const out = await comprimirVideo(mp4(40 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d });
    expect(out.byteLength).toBe(10 * MB);
    expect(ejecutar).toHaveBeenCalledTimes(2);
    expect(await readdir(d)).toEqual([]);
  });

  it('calcula la tasa con la duración que dijo ffprobe', async () => {
    const d = await conCarpeta();
    const ejecutar = falso(5 * MB, '100\n');
    await comprimirVideo(mp4(30 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d });
    const argsFfmpeg = ejecutar.mock.calls.find((c) => c[0] === 'ffmpeg')![1];
    const tasa = Number(argsFfmpeg[argsFfmpeg.indexOf('-b:v') + 1]);
    // Se apunta al 90 % del tope (deja margen al contenedor), no al tope entero.
    expect(tasa).toBe(tasaDeVideo(100, Math.floor(16 * MB * 0.9)));
    expect(tasa).toBe(Math.floor((Math.floor(16 * MB * 0.9) * 8) / 100) - 64_000);
    expect(((tasa + 64_000) * 100) / 8).toBeLessThan(15 * MB);
  });

  it('el sondeo con ffprobe también lleva solo archivos locales y el lector de mp4/mov', async () => {
    const d = await conCarpeta();
    const ejecutar = falso(5 * MB, '100\n');
    await comprimirVideo(mp4(30 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d });
    const sondeo = ejecutar.mock.calls.find((c) => c[0] === 'ffprobe')![1];
    expect(sondeo.slice(sondeo.indexOf('-protocol_whitelist'), sondeo.indexOf('-protocol_whitelist') + 2)).toEqual(['-protocol_whitelist', 'file']);
    expect(sondeo[sondeo.indexOf('-f') + 1]).toBe('mov');
  });

  it('si el resultado todavía pasa del tope, avisa en sencillo', async () => {
    const d = await conCarpeta();
    await expect(comprimirVideo(mp4(40 * MB), 16 * MB, { ejecutar: falso(17 * MB), rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d })).rejects.toThrow(/16 MB/);
    expect(await readdir(d)).toEqual([]);
  });

  it('si el resultado no es un mp4 de verdad, no sirve', async () => {
    const d = await conCarpeta();
    const ejecutar = vi.fn(async (ruta: string, args: string[]) => {
      if (ruta.includes('ffprobe')) return new TextEncoder().encode('60');
      await writeFile(args.at(-1)!, new Uint8Array(1000));
      return new Uint8Array();
    });
    await expect(comprimirVideo(mp4(20 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un video demasiado largo para caber en 16 MB se explica, sin intentar comprimirlo', async () => {
    const d = await conCarpeta();
    const ejecutar = falso(1 * MB, String(4 * 3600));
    await expect(comprimirVideo(mp4(40 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d })).rejects.toThrow(/muy largo/);
    expect(ejecutar.mock.calls.some((c) => c[0] === 'ffmpeg')).toBe(false);
  });

  it('si ffmpeg falla, el texto técnico no sale', async () => {
    const d = await conCarpeta();
    const ejecutar = vi.fn(async (ruta: string) => {
      if (ruta.includes('ffprobe')) return new TextEncoder().encode('60');
      throw new Error('/usr/bin/ffmpeg: invalid data found when processing input /tmp/secreto');
    });
    const err = await comprimirVideo(mp4(20 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as Error).message).not.toContain('secreto');
    expect(await readdir(d)).toEqual([]);
  });

  it('si ffmpeg no está instalado, lo dice para avisar al equipo técnico', async () => {
    const d = await conCarpeta();
    const ejecutar = vi.fn(async () => {
      throw Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT' });
    });
    await expect(comprimirVideo(mp4(20 * MB), 16 * MB, { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('dos videos a la vez se comprimen uno tras otro, no juntos', async () => {
    const d = await conCarpeta();
    let activos = 0;
    let maximo = 0;
    const ejecutar = vi.fn(async (ruta: string, args: string[]) => {
      if (ruta.includes('ffprobe')) return new TextEncoder().encode('60');
      activos++;
      maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 20));
      await writeFile(args.at(-1)!, mp4(5 * MB));
      activos--;
      return new Uint8Array();
    });
    const deps = { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d };
    await Promise.all([comprimirVideo(mp4(20 * MB), 16 * MB, deps), comprimirVideo(mp4(20 * MB), 16 * MB, deps)]);
    expect(maximo).toBe(1);
  });

  it('un fallo no frena la fila: el siguiente video se comprime igual', async () => {
    const d = await conCarpeta();
    let primera = true;
    const ejecutar = vi.fn(async (ruta: string, args: string[]) => {
      if (ruta.includes('ffprobe')) {
        if (primera) {
          primera = false;
          throw new Error('video roto');
        }
        return new TextEncoder().encode('60');
      }
      await writeFile(args.at(-1)!, mp4(5 * MB));
      return new Uint8Array();
    });
    const deps = { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d };
    const [malo, bueno] = await Promise.allSettled([comprimirVideo(mp4(20 * MB), 16 * MB, deps), comprimirVideo(mp4(20 * MB), 16 * MB, deps)]);
    expect(malo.status).toBe('rejected');
    expect(bueno.status).toBe('fulfilled');
  });

  it('con la fila llena (una en curso y otra esperando) rechaza la siguiente en sencillo, y se libera al terminar', async () => {
    const d = await conCarpeta();
    let soltar: () => void = () => undefined;
    const traba = new Promise<void>((r) => (soltar = r));
    const ejecutar = vi.fn(async (ruta: string, args: string[]) => {
      if (ruta.includes('ffprobe')) return new TextEncoder().encode('60');
      await traba;
      await writeFile(args.at(-1)!, mp4(5 * MB));
      return new Uint8Array();
    });
    const deps = { ejecutar, rutaFfmpeg: 'ffmpeg', rutaFfprobe: 'ffprobe', carpeta: d };
    const a = comprimirVideo(mp4(20 * MB), 16 * MB, deps);
    const b = comprimirVideo(mp4(20 * MB), 16 * MB, deps);
    await expect(comprimirVideo(mp4(20 * MB), 16 * MB, deps)).rejects.toBeInstanceOf(ServiceUnavailableException);
    soltar();
    await Promise.all([a, b]);
    // Ya hay lugar otra vez.
    await expect(comprimirVideo(mp4(20 * MB), 16 * MB, deps)).resolves.toBeInstanceOf(Uint8Array);
  });
});
