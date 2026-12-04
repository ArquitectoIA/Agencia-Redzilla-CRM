import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ARGS_NOTA_DE_VOZ, aNotaDeVoz, ejecutarProceso } from './audio-converter.js';

const NODE = process.execPath;
const opciones = { timeoutMs: 5_000, maxSalida: 1024 };

describe('ejecutarProceso (el que lanza ffmpeg)', () => {
  it('le pasa la entrada por stdin y devuelve lo que sale por stdout', async () => {
    const salida = await ejecutarProceso(NODE, ['-e', 'process.stdin.pipe(process.stdout)'], Uint8Array.from([1, 2, 3, 4]), opciones);
    expect(Array.from(salida)).toEqual([1, 2, 3, 4]);
  });

  it('si el programa termina con error, rechaza con lo que dijo por stderr', async () => {
    await expect(ejecutarProceso(NODE, ['-e', 'process.stderr.write("formato roto"); process.exit(3)'], Uint8Array.from([1]), opciones)).rejects.toThrow('formato roto');
  });

  it('si el programa no existe, lo dice con un código reconocible', async () => {
    const err = await ejecutarProceso('programa-que-no-existe-xyz', [], Uint8Array.from([1]), opciones).catch((e: unknown) => e);
    expect((err as { code?: string }).code).toBe('ENOENT');
  });

  it('si se pasa del tiempo, lo corta', async () => {
    const t0 = Date.now();
    await expect(ejecutarProceso(NODE, ['-e', 'setInterval(() => {}, 1000)'], Uint8Array.from([1]), { ...opciones, timeoutMs: 300 })).rejects.toThrow(/tard/i);
    expect(Date.now() - t0).toBeLessThan(4_000);
  });

  it('si la salida pasa del tope, lo corta antes de llenar la memoria', async () => {
    await expect(ejecutarProceso(NODE, ['-e', 'process.stdout.write(Buffer.alloc(100000, 1)); setInterval(() => {}, 1000)'], Uint8Array.from([1]), { ...opciones, maxSalida: 2048 })).rejects.toThrow(/pesa demasiado|grande/i);
  });

  it('aguanta que el programa cierre su entrada sin leerla (no se cae por EPIPE)', async () => {
    const grande = new Uint8Array(4 * 1024 * 1024);
    await expect(ejecutarProceso(NODE, ['-e', 'process.exit(0)'], grande, opciones)).resolves.toBeInstanceOf(Uint8Array);
  });
});

describe('aNotaDeVoz', () => {
  const entrada = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 9, 9]);
  const ogg = Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 1, 2, 3]);

  it('pide OGG/Opus de una sola voz y sin metadatos, solo por pipe (sin abrir archivos ni redes)', async () => {
    const ejecutar = vi.fn(async () => ogg);
    const r = await aNotaDeVoz(entrada, { ejecutar, ruta: 'ffmpeg' });
    expect(r).toBe(ogg);
    const [ruta, args, datos] = ejecutar.mock.calls[0] as unknown as [string, string[], Uint8Array];
    expect(ruta).toBe('ffmpeg');
    expect(datos).toBe(entrada);
    expect(args).toEqual(ARGS_NOTA_DE_VOZ);
    const j = args.join(' ');
    expect(j).toContain('-protocol_whitelist pipe');
    expect(j).toContain('-i pipe:0');
    expect(j).toContain('-ac 1');
    expect(j).toContain('-c:a libopus');
    expect(j).toContain('-f ogg pipe:1');
    expect(j).toContain('-map_metadata -1');
    expect(j).toContain('-t 600');
  });

  it('si ffmpeg no está instalado, avisa que el servidor no puede (503), sin mostrar rutas', async () => {
    const ejecutar = vi.fn(async () => {
      throw Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' });
    });
    const err = await aNotaDeVoz(entrada, { ejecutar, ruta: 'C:\\secreto\\ffmpeg' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((err as ServiceUnavailableException).getResponse())).not.toContain('secreto');
  });

  it('si ffmpeg no entiende la grabación, avisa con un mensaje claro (400) y no repite su salida técnica', async () => {
    const ejecutar = vi.fn(async () => {
      throw new Error('Invalid data found when processing input /tmp/xyz');
    });
    const err = await aNotaDeVoz(entrada, { ejecutar, ruta: 'ffmpeg' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((err as BadRequestException).getResponse())).not.toContain('/tmp/xyz');
  });

  it('si la conversión no produce un OGG, no lo da por bueno', async () => {
    const ejecutar = vi.fn(async () => Uint8Array.from([0, 0, 0, 0, 0]));
    await expect(aNotaDeVoz(entrada, { ejecutar, ruta: 'ffmpeg' })).rejects.toBeInstanceOf(BadRequestException);
    const vacio = vi.fn(async () => new Uint8Array(0));
    await expect(aNotaDeVoz(entrada, { ejecutar: vacio, ruta: 'ffmpeg' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
