import { spawn } from 'node:child_process';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../config/env.js';

export interface OpcionesProceso {
  timeoutMs: number;
  /** Tope de bytes de salida: pasado eso se corta el programa para no llenar la memoria. */
  maxSalida: number;
}

/**
 * Lanza un programa (sin shell, con los argumentos aparte), le entrega `entrada` por stdin y devuelve lo que escribe por
 * stdout. Se corta si tarda de más o si produce demasiado. Si el programa no existe, el error trae `code: 'ENOENT'`.
 */
export function ejecutarProceso(ruta: string, args: string[], entrada: Uint8Array, opciones: OpcionesProceso): Promise<Uint8Array> {
  return new Promise((resolver, rechazar) => {
    const proceso = spawn(ruta, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const trozos: Buffer[] = [];
    let bytes = 0;
    let stderr = '';
    let terminado = false;
    const terminar = (fin: () => void) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(reloj);
      fin();
    };
    const cortar = (motivo: Error) => {
      proceso.kill('SIGKILL');
      terminar(() => rechazar(motivo));
    };
    const reloj = setTimeout(() => cortar(new Error('El programa tardó demasiado y se cortó')), opciones.timeoutMs);

    proceso.on('error', (err) => terminar(() => rechazar(err)));
    proceso.stdout.on('data', (d: Buffer) => {
      bytes += d.byteLength;
      if (bytes > opciones.maxSalida) return cortar(new Error('El resultado pesa demasiado y se cortó'));
      trozos.push(d);
    });
    proceso.stderr.on('data', (d: Buffer) => {
      if (stderr.length < 2000) stderr += d.toString('utf8');
    });
    proceso.on('close', (codigo) => {
      terminar(() => (codigo === 0 ? resolver(new Uint8Array(Buffer.concat(trozos))) : rechazar(new Error(stderr.trim() || `El programa terminó con el código ${codigo}`))));
    });
    // Si el programa cierra su entrada sin leerla (formato roto), escribir da EPIPE: no es un fallo aparte, ya lo cuenta `close`.
    proceso.stdin.on('error', () => undefined);
    proceso.stdin.end(Buffer.from(entrada.buffer, entrada.byteOffset, entrada.byteLength));
  });
}

/**
 * Argumentos de ffmpeg para una nota de voz de WhatsApp: OGG con Opus, una sola voz, 48 kHz, sin metadatos ni imagen.
 * Solo se permite el protocolo `pipe`: lo que traiga el archivo no puede mandar a ffmpeg a abrir otros archivos ni redes.
 */
export const ARGS_NOTA_DE_VOZ = [
  '-hide_banner',
  '-loglevel',
  'error',
  '-protocol_whitelist',
  'pipe',
  '-i',
  'pipe:0',
  '-vn',
  '-map_metadata',
  '-1',
  '-ac',
  '1',
  '-ar',
  '48000',
  '-c:a',
  'libopus',
  '-b:a',
  '32k',
  '-application',
  'voip',
  // Tope de duración: la pantalla corta a los 5 minutos, así que nada legítimo pasa de aquí.
  '-t',
  '600',
  '-f',
  'ogg',
  'pipe:1',
];

const MAX_SALIDA = 16 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export interface DepsConversion {
  ejecutar?: (ruta: string, args: string[], entrada: Uint8Array, opciones: OpcionesProceso) => Promise<Uint8Array>;
  ruta?: string;
}

/** Convierte una grabación del navegador (WebM, OGG o MP4) en una nota de voz de WhatsApp (OGG/Opus). */
export async function aNotaDeVoz(data: Uint8Array, deps: DepsConversion = {}): Promise<Uint8Array> {
  const ejecutar = deps.ejecutar ?? ejecutarProceso;
  const ruta = deps.ruta ?? env().FFMPEG_PATH;
  let salida: Uint8Array;
  try {
    salida = await ejecutar(ruta, ARGS_NOTA_DE_VOZ, data, { timeoutMs: TIMEOUT_MS, maxSalida: MAX_SALIDA });
  } catch (e) {
    // El texto técnico de ffmpeg (rutas, versiones) no sale al usuario.
    if ((e as { code?: string }).code === 'ENOENT') throw new ServiceUnavailableException('Este servidor todavía no puede convertir grabaciones en notas de voz. Avisa al equipo técnico.');
    throw new BadRequestException('No se pudo procesar la grabación. Vuelve a grabarla.');
  }
  // Un OGG de verdad empieza por «OggS»: si no, la conversión no sirvió.
  if (salida.byteLength < 4 || salida[0] !== 0x4f || salida[1] !== 0x67 || salida[2] !== 0x67 || salida[3] !== 0x53) {
    throw new BadRequestException('No se pudo procesar la grabación. Vuelve a grabarla.');
  }
  // ffmpeg da por buena una grabación sin audio (micrófono mudo, corte al empezar) y devuelve un OGG válido de milésimas de
  // segundo; WhatsApp lo rechaza con «Media file scrutiny failed» (131053). Se corta aquí, antes de gastar el envío.
  const duracion = duracionDeOgg(salida);
  if (duracion === null || duracion < MIN_NOTA_DE_VOZ_S) throw new BadRequestException(MENSAJE_GRABACION_VACIA);
  return salida;
}

/** Lo menos que dura una nota de voz que vale la pena mandar: por debajo no hay voz, solo el arranque del micrófono. */
export const MIN_NOTA_DE_VOZ_S = 0.5;
export const MENSAJE_GRABACION_VACIA = 'La grabación quedó vacía o muy corta. Revisa que el micrófono funcione, habla un poco más y vuelve a grabarla.';

/**
 * Lo que dura un OGG/Opus, en segundos: se recorren sus páginas y se lee la posición de la última (en Opus siempre cuenta
 * muestras a 48 kHz). Nulo si el archivo está truncado o no trae ninguna posición válida.
 */
export function duracionDeOgg(data: Uint8Array): number | null {
  const vista = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = 0;
  let ultima: number | null = null;
  while (pos + 27 <= data.byteLength) {
    if (data[pos] !== 0x4f || data[pos + 1] !== 0x67 || data[pos + 2] !== 0x67 || data[pos + 3] !== 0x53) break;
    const segmentos = data[pos + 26];
    if (pos + 27 + segmentos > data.byteLength) break;
    let cuerpo = 0;
    for (let i = 0; i < segmentos; i++) cuerpo += data[pos + 27 + i];
    const bajo = vista.getUint32(pos + 6, true);
    const alto = vista.getUint32(pos + 10, true);
    // Todo en unos significa «esta página no cierra ningún paquete»: no cuenta.
    if (!(bajo === 0xffffffff && alto === 0xffffffff)) ultima = alto * 2 ** 32 + bajo;
    pos += 27 + segmentos + cuerpo;
  }
  return ultima === null ? null : ultima / 48_000;
}
