import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

export type ClaseDeArchivo = 'IMAGE' | 'AUDIO' | 'VIDEO' | 'DOCUMENT';

const MB = 1024 * 1024;

/** Límites de Meta por clase de archivo. */
const LIMITES: Record<ClaseDeArchivo, number> = { IMAGE: 5 * MB, AUDIO: 16 * MB, VIDEO: 16 * MB, DOCUMENT: 100 * MB };

/**
 * Tipos que se pueden enviar por WhatsApp, por clase. Todo lo demás se rechaza: nada que un navegador pueda interpretar
 * como página (SVG, HTML, JavaScript) ni ejecutables. WhatsApp solo acepta imágenes JPEG y PNG como imagen.
 */
const TIPOS: Record<ClaseDeArchivo, string[]> = {
  IMAGE: ['image/jpeg', 'image/png'],
  AUDIO: ['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr'],
  VIDEO: ['video/mp4', 'video/3gpp'],
  DOCUMENT: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
  ],
};

const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/csv': 'csv',
};

const soloTipo = (mimeType: string) => mimeType.split(';')[0].trim().toLowerCase();

export function claseDeArchivo(mimeType: string): ClaseDeArchivo | null {
  const tipo = soloTipo(mimeType);
  for (const clase of Object.keys(TIPOS) as ClaseDeArchivo[]) if (TIPOS[clase].includes(tipo)) return clase;
  return null;
}

/** Cuántos bytes admite este tipo, o nulo si no se admite. Sirve para cortar la subida antes de leerla entera. */
export function limiteDeSubida(mimeType: string): number | null {
  const clase = claseDeArchivo(mimeType);
  return clase ? LIMITES[clase] : null;
}

/**
 * Cómo sale un archivo que ya existe (al reenviarlo): como su clase si cabe en el límite de Meta; si es un video o un audio que pasa
 * de ahí pero cabe como documento, sale como documento (así lo hace WhatsApp); si ni así cabe, nulo.
 */
export function claseParaEnviar(kind: ClaseDeArchivo, bytes: number): ClaseDeArchivo | null {
  if (bytes <= LIMITES[kind]) return kind;
  if ((kind === 'VIDEO' || kind === 'AUDIO') && bytes <= LIMITES.DOCUMENT) return 'DOCUMENT';
  return null;
}

/** El tope en MB de un archivo que se reenvía, para decirlo en los avisos: un video o audio puede ir hasta el de los documentos. */
export const topeDeReenvioMB = (kind: ClaseDeArchivo) => (kind === 'VIDEO' || kind === 'AUDIO' ? LIMITES.DOCUMENT : LIMITES[kind]) / MB;

/** Lo más que pueden pesar, juntos, los archivos de un mismo reenvío: se leen a memoria y van a varios chats a la vez. */
export const MAX_PESO_POR_REENVIO = 300 * MB;

const empieza = (data: Uint8Array, firma: number[], desde = 0) => firma.every((b, i) => data[desde + i] === b);
const ascii = (s: string) => Array.from(Buffer.from(s, 'ascii'));

/** ¿El contenido real corresponde al tipo que dice tener? No basta con fiarse del nombre ni del tipo que declara quien sube. */
function contenidoCorresponde(tipo: string, data: Uint8Array): boolean {
  switch (tipo) {
    case 'image/jpeg':
      return empieza(data, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return empieza(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'video/mp4':
    case 'video/3gpp':
    case 'audio/mp4':
      return empieza(data, ascii('ftyp'), 4);
    case 'audio/ogg':
      return empieza(data, ascii('OggS'));
    case 'audio/mpeg':
      return empieza(data, ascii('ID3')) || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0);
    case 'audio/aac':
      return data[0] === 0xff && (data[1] & 0xf6) === 0xf0;
    case 'audio/amr':
      return empieza(data, ascii('#!AMR'));
    case 'application/pdf':
      return empieza(data, ascii('%PDF'));
    case 'application/msword':
    case 'application/vnd.ms-excel':
    case 'application/vnd.ms-powerpoint':
      return empieza(data, [0xd0, 0xcf, 0x11, 0xe0]);
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return empieza(data, [0x50, 0x4b]);
    case 'text/plain':
    case 'text/csv':
      // Texto de verdad: sin bytes nulos al principio.
      return !data.subarray(0, 1024).includes(0);
    default:
      return false;
  }
}

/** Nombre limpio: sin rutas, sin caracteres que estorban y de largo razonable. */
export function nombreSeguro(fileName: string | undefined, mimeType: string): string {
  const base = (fileName ?? '').split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const limpio = base.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim();
  if (!limpio || /^\.+$/.test(limpio)) return `archivo.${EXTENSION[soloTipo(mimeType)] ?? 'bin'}`;
  if (limpio.length <= 120) return limpio;
  const punto = limpio.lastIndexOf('.');
  const extension = punto > 0 && limpio.length - punto <= 10 ? limpio.slice(punto) : '';
  return limpio.slice(0, 120 - extension.length) + extension;
}

export interface SubidaValida {
  kind: ClaseDeArchivo;
  mimeType: string;
  fileName: string;
}

/**
 * Lo que graba un navegador con el micrófono: WebM (Chrome, Edge, Opera), OGG (Firefox) o MP4 (Safari). No se envía tal
 * cual: se convierte a la nota de voz de WhatsApp (OGG/Opus).
 */
const TIPOS_GRABACION = ['audio/webm', 'audio/ogg', 'audio/mp4'];

/** Cuántos bytes admite una grabación de este tipo, o nulo si no es una grabación de audio de un navegador. */
export function limiteDeGrabacion(mimeType: string): number | null {
  return TIPOS_GRABACION.includes(soloTipo(mimeType)) ? LIMITES.AUDIO : null;
}

/** Comprueba una grabación del navegador antes de convertirla: tipo de audio, contenido real, no vacía y dentro del límite. */
export function validarGrabacion(input: { mimeType: string; data: Uint8Array }): void {
  const tipo = soloTipo(input.mimeType);
  if (!TIPOS_GRABACION.includes(tipo)) throw new BadRequestException('La grabación no tiene un formato de audio válido');
  if (input.data.byteLength === 0) throw new BadRequestException('La grabación está vacía');
  if (input.data.byteLength > LIMITES.AUDIO) throw new PayloadTooLargeException(`La grabación pesa demasiado: el máximo es ${LIMITES.AUDIO / MB} MB`);
  const corresponde = tipo === 'audio/webm' ? empieza(input.data, [0x1a, 0x45, 0xdf, 0xa3]) : contenidoCorresponde(tipo, input.data);
  if (!corresponde) throw new BadRequestException('El contenido de la grabación no corresponde a su formato');
}

/** Comprueba un archivo subido: tipo permitido, contenido real, no vacío y dentro del límite de su clase. */
export function validarSubida(input: { mimeType: string; fileName?: string; data: Uint8Array }): SubidaValida {
  const tipo = soloTipo(input.mimeType);
  const kind = claseDeArchivo(tipo);
  if (!kind) throw new BadRequestException('Ese tipo de archivo no se puede enviar por WhatsApp. Usa imágenes JPG o PNG, video MP4, audio o documentos de oficina o PDF.');
  if (input.data.byteLength === 0) throw new BadRequestException('El archivo está vacío');
  if (input.data.byteLength > LIMITES[kind]) {
    throw new PayloadTooLargeException(`El archivo pesa demasiado: el máximo para este tipo es ${LIMITES[kind] / MB} MB`);
  }
  if (!contenidoCorresponde(tipo, input.data)) throw new BadRequestException('El contenido del archivo no corresponde a su tipo');
  return { kind, mimeType: tipo, fileName: nombreSeguro(input.fileName, tipo) };
}
