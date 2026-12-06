import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ARGS_NOTA_DE_VOZ, aNotaDeVoz, duracionDeOgg, ejecutarProceso, MENSAJE_GRABACION_VACIA } from './audio-converter.js';

/** Una página Ogg de verdad (cabecera de 27 bytes, un segmento) que cierra en la muestra `granule`; `granule` nulo = «sin posición». */
function paginaOgg(granule: number | null, cuerpo = 4, segmentos = 1): Uint8Array {
  // Cada segmento mide `cuerpo` bytes; las páginas reales de ffmpeg traen varios.
  const d = new Uint8Array(27 + segmentos + segmentos * cuerpo);
  d.set([0x4f, 0x67, 0x67, 0x53], 0);
  const v = new DataView(d.buffer);
  if (granule === null) {
    v.setUint32(6, 0xffffffff, true);
    v.setUint32(10, 0xffffffff, true);
  } else {
    v.setUint32(6, granule % 2 ** 32, true);
    v.setUint32(10, Math.floor(granule / 2 ** 32), true);
  }
  d[26] = segmentos;
  for (let i = 0; i < segmentos; i++) d[27 + i] = cuerpo;
  return d;
}
const unir = (...partes: Uint8Array[]) => Uint8Array.from(partes.flatMap((p) => [...p]));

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
  const ogg = paginaOgg(48_000 * 3);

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

  it('una grabación sin audio (OGG válido de milésimas de segundo) no se manda: WhatsApp la rechazaría', async () => {
    // Medidas reales de ffmpeg: 0,001 s de entrada dan un OGG de 0,014 s (≈ 672 muestras).
    const casi = vi.fn(async () => paginaOgg(672));
    const err = await aNotaDeVoz(entrada, { ejecutar: casi, ruta: 'ffmpeg' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as BadRequestException).message).toBe(MENSAJE_GRABACION_VACIA);
    const cero = vi.fn(async () => paginaOgg(0));
    await expect(aNotaDeVoz(entrada, { ejecutar: cero, ruta: 'ffmpeg' })).rejects.toThrow(MENSAJE_GRABACION_VACIA);
  });

  it('el límite: justo por debajo de medio segundo se rechaza y desde medio segundo pasa', async () => {
    await expect(aNotaDeVoz(entrada, { ejecutar: vi.fn(async () => paginaOgg(23_999)), ruta: 'ffmpeg' })).rejects.toThrow(MENSAJE_GRABACION_VACIA);
    const justo = paginaOgg(24_000);
    await expect(aNotaDeVoz(entrada, { ejecutar: vi.fn(async () => justo), ruta: 'ffmpeg' })).resolves.toBe(justo);
  });

  it('un OGG cortado, sin ninguna posición válida, no se da por bueno', async () => {
    await expect(aNotaDeVoz(entrada, { ejecutar: vi.fn(async () => Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 1, 2, 3])), ruta: 'ffmpeg' })).rejects.toThrow(MENSAJE_GRABACION_VACIA);
    await expect(aNotaDeVoz(entrada, { ejecutar: vi.fn(async () => paginaOgg(null)), ruta: 'ffmpeg' })).rejects.toThrow(MENSAJE_GRABACION_VACIA);
  });
});

describe('duracionDeOgg', () => {
  it('lee la posición de la última página con posición, a 48 kHz', () => {
    expect(duracionDeOgg(paginaOgg(48_000))).toBe(1);
    expect(duracionDeOgg(unir(paginaOgg(0), paginaOgg(96_000), paginaOgg(240_000)))).toBe(5);
  });
  it('una página «sin posición» al final no borra la anterior', () => {
    expect(duracionDeOgg(unir(paginaOgg(96_000), paginaOgg(null)))).toBe(2);
  });
  it('aguanta posiciones de más de 32 bits', () => {
    expect(duracionDeOgg(paginaOgg(2 ** 32 + 48_000))).toBeCloseTo((2 ** 32 + 48_000) / 48_000, 5);
  });
  it('un archivo cortado a mitad de la cabecera o del cuerpo se queda con lo que sí se leyó', () => {
    const bueno = unir(paginaOgg(48_000), paginaOgg(96_000));
    expect(duracionDeOgg(bueno.subarray(0, bueno.byteLength - 10))).toBe(1);
  });
  it('recorre páginas con varios segmentos sin perder las siguientes (como las de ffmpeg)', () => {
    const ogg = unir(paginaOgg(0, 19, 3), paginaOgg(48_000, 255, 4), paginaOgg(144_000, 7, 2));
    expect(duracionDeOgg(ogg)).toBe(3);
  });
  it('una última página cortada a mitad de su tabla de segmentos no se cuenta; una de cuerpo cortado sí', () => {
    const base = unir(paginaOgg(48_000), paginaOgg(96_000, 4, 3));
    // Deja la cabecera de 27 bytes pero sin toda su tabla de segmentos (3 de 3 → quedan 1).
    expect(duracionDeOgg(base.subarray(0, 32 + 27 + 1))).toBe(1);
    // Cuerpo cortado: la cabecera y la tabla están completas.
    expect(duracionDeOgg(base.subarray(0, base.byteLength - 3))).toBe(2);
  });
  it('basura a mitad de archivo corta el recorrido pero conserva lo ya leído', () => {
    const bueno = paginaOgg(48_000);
    expect(duracionDeOgg(unir(bueno, Uint8Array.from({ length: 40 }, () => 7), paginaOgg(480_000)))).toBe(1);
  });
  it('una página de solo cabecera (0 segmentos) justo al final no cuelga ni cuenta mal', () => {
    expect(duracionDeOgg(unir(paginaOgg(48_000), paginaOgg(96_000, 0, 0)))).toBe(2);
  });
  it('funciona sobre un trozo de un buffer más grande (con desplazamiento)', () => {
    const ogg = paginaOgg(48_000);
    const grande = unir(Uint8Array.from([9, 9, 9, 9, 9]), ogg);
    expect(duracionDeOgg(grande.subarray(5))).toBe(1);
  });
  it('lo que no es OGG o está vacío da nulo', () => {
    expect(duracionDeOgg(new Uint8Array(0))).toBeNull();
    expect(duracionDeOgg(Uint8Array.from([1, 2, 3, 4, 5]))).toBeNull();
  });
});
