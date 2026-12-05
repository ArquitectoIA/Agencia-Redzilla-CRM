import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../config/env.js';
import { ejecutarProceso, type OpcionesProceso } from './audio-converter.js';

const MB = 1024 * 1024;
/** Lo que se le deja al audio dentro del peso total. */
const AUDIO_BPS = 64_000;
/** Menos de esto para la imagen ya no se ve nada: el video es demasiado largo para caber. */
const MIN_VIDEO_BPS = 100_000;
/** Se apunta un poco por debajo del tope: el contenedor y los saltos de la tasa suman unos bytes. */
const MARGEN = 0.9;
const TIMEOUT_SONDEO_MS = 30_000;
const TIMEOUT_COMPRESION_MS = 8 * 60_000;
/** Tope duro de lo que ffmpeg puede escribir: si lo pasa, el resultado se descarta y no se llena el disco. */
const TOPE_DURO_BYTES = 17 * MB;

/** Tasa de bits (por segundo) que se le puede dar a la imagen para que el video entre en `maxBytes`, o nulo si no queda lugar. */
export function tasaDeVideo(duracionSegundos: number, maxBytes: number): number | null {
  if (!Number.isFinite(duracionSegundos) || duracionSegundos <= 0) return null;
  const tasa = Math.floor((maxBytes * 8) / duracionSegundos) - AUDIO_BPS;
  return tasa >= MIN_VIDEO_BPS ? tasa : null;
}

/**
 * Argumentos de ffmpeg para dejar un video de un cliente en un MP4 liviano que WhatsApp acepte. El video viene de fuera: solo se
 * abren archivos locales (nada de redes ni listas que apunten a otros archivos) y se fuerza el lector de mp4/mov.
 */
export function argsDeCompresion(entrada: string, salida: string, tasa: number): string[] {
  const ancho = tasa >= 800_000 ? 1280 : tasa >= 300_000 ? 854 : 640;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    // Un video de fuera puede declarar una imagen enorme: ningún bloque de memoria pasa de 512 MB y se usan pocos hilos.
    '-max_alloc',
    String(512 * MB),
    '-protocol_whitelist',
    'file',
    '-threads',
    '2',
    '-f',
    'mov',
    '-i',
    entrada,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-map_metadata',
    '-1',
    '-vf',
    `scale='min(${ancho},iw)':-2`,
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    String(tasa),
    '-maxrate',
    String(Math.floor(tasa * 1.2)),
    '-bufsize',
    String(tasa * 2),
    '-c:a',
    'aac',
    '-b:a',
    String(AUDIO_BPS),
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-fs',
    String(TOPE_DURO_BYTES),
    '-f',
    'mp4',
    salida,
  ];
}

export interface DepsVideo {
  ejecutar?: (ruta: string, args: string[], entrada: Uint8Array, opciones: OpcionesProceso) => Promise<Uint8Array>;
  rutaFfmpeg?: string;
  rutaFfprobe?: string;
  /** Carpeta donde se crean los archivos de trabajo (por defecto, la temporal del sistema). */
  carpeta?: string;
}

/** Cuántas compresiones puede haber a la vez entre la que corre y las que esperan: más que esto se rechaza para no acumular trabajo (y memoria). */
export const MAX_COMPRESIONES_EN_COLA = 2;

/** Los videos se comprimen de a uno: ffmpeg gasta el procesador que le den y el servidor atiende a más gente. */
let cola: Promise<unknown> = Promise.resolve();
let enCola = 0;
const enSerie = <T>(trabajo: () => Promise<T>): Promise<T> => {
  if (enCola >= MAX_COMPRESIONES_EN_COLA) {
    return Promise.reject(new ServiceUnavailableException('Hay otros videos comprimiéndose ahora. Prueba de nuevo en unos minutos.'));
  }
  enCola++;
  const turno = cola.then(trabajo, trabajo).finally(() => {
    enCola--;
  });
  cola = turno.catch(() => undefined);
  return turno;
};

const noEstaInstalado = (e: unknown) => (e as { code?: string }).code === 'ENOENT';
const SIN_FFMPEG = 'Este servidor todavía no puede comprimir videos. Avisa al equipo técnico.';
const NO_SE_PUDO = 'No se pudo comprimir el video para reenviarlo.';

/**
 * Comprime un video para que pese como mucho `maxBytes` (WhatsApp solo acepta 16 MB como video). Devuelve un MP4 nuevo; el original
 * no se toca. Los errores salen en sencillo: el texto técnico de ffmpeg (rutas, versiones) nunca llega a la persona.
 */
export function comprimirVideo(data: Uint8Array, maxBytes: number, deps: DepsVideo = {}): Promise<Uint8Array> {
  return enSerie(async () => {
    const ejecutar = deps.ejecutar ?? ejecutarProceso;
    const ffmpeg = deps.rutaFfmpeg ?? env().FFMPEG_PATH;
    const ffprobe = deps.rutaFfprobe ?? env().FFPROBE_PATH;
    const trabajo = await mkdtemp(join(deps.carpeta ?? tmpdir(), 'redzy-video-'));
    try {
      const entrada = join(trabajo, 'entrada');
      const salida = join(trabajo, 'salida.mp4');
      // Va a un archivo (no por tubería): muchos videos del teléfono traen el índice al final y así no se pueden leer en orden.
      await writeFile(entrada, data);

      let duracion: number;
      try {
        const texto = await ejecutar(ffprobe, ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', entrada], new Uint8Array(), { timeoutMs: TIMEOUT_SONDEO_MS, maxSalida: MB });
        duracion = Number(new TextDecoder().decode(texto).trim());
      } catch (e) {
        if (noEstaInstalado(e)) throw new ServiceUnavailableException(SIN_FFMPEG);
        throw new BadRequestException(NO_SE_PUDO);
      }

      const tasa = tasaDeVideo(duracion, Math.floor(maxBytes * MARGEN));
      if (tasa === null) {
        throw new BadRequestException(Number.isFinite(duracion) && duracion > 0 ? `Este video es muy largo para comprimirlo a ${Math.floor(maxBytes / MB)} MB.` : NO_SE_PUDO);
      }

      try {
        await ejecutar(ffmpeg, argsDeCompresion(entrada, salida, tasa), new Uint8Array(), { timeoutMs: TIMEOUT_COMPRESION_MS, maxSalida: MB });
      } catch (e) {
        if (noEstaInstalado(e)) throw new ServiceUnavailableException(SIN_FFMPEG);
        throw new BadRequestException(NO_SE_PUDO);
      }

      const resultado = new Uint8Array(await readFile(salida).catch(() => Buffer.alloc(0)));
      if (resultado.byteLength > maxBytes) throw new BadRequestException(`Aun comprimido, el video pesa más de ${Math.floor(maxBytes / MB)} MB y WhatsApp no lo deja pasar.`);
      // Un MP4 de verdad trae la marca «ftyp» al principio.
      const esMp4 = resultado.byteLength > 12 && resultado[4] === 0x66 && resultado[5] === 0x74 && resultado[6] === 0x79 && resultado[7] === 0x70;
      if (!esMp4) throw new BadRequestException(NO_SE_PUDO);
      return resultado;
    } finally {
      // Con reintentos: si ffmpeg se cortó por el tiempo, el sistema puede tardar un instante en soltar sus archivos.
      await rm(trabajo, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => undefined);
    }
  });
}
