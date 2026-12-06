import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { nombreSeguro } from './attachment-rules.js';

/** Topes de WhatsApp para un sticker (WebP): 100 KB si es quieto y 500 KB si es animado. Fuente: documentación de Meta (mensajes de sticker). */
export const MAX_STICKER_QUIETO = 100 * 1024;
export const MAX_STICKER_ANIMADO = 500 * 1024;
/** Lo más que puede pesar cualquier sticker: sirve para cortar la subida antes de leerla entera. */
export const MAX_STICKER_SUBIDA = MAX_STICKER_ANIMADO;

export const MENSAJE_SOLO_WEBP = 'Los stickers deben ser archivos WebP (.webp). Convierte tu imagen a WebP y vuelve a subirla.';

const texto = (data: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...data.subarray(desde, hasta));

/** Lo que mide un sticker para WhatsApp: exactamente 512×512 (si no, Meta rechaza el envío con «incorrect dimensions», código 131053). */
export const LADO_STICKER = 512;

/**
 * El tamaño de un WebP, leído de su cabecera (sin decodificar la imagen). Los tres formatos lo guardan distinto:
 * «VP8 » (con pérdida), «VP8L» (sin pérdida) y «VP8X» (cabecera ampliada, el de los animados). Nulo si no se puede leer.
 */
export function dimensionesWebp(data: Uint8Array): { ancho: number; alto: number } | null {
  if (data.byteLength < 30 || texto(data, 0, 4) !== 'RIFF' || texto(data, 8, 12) !== 'WEBP') return null;
  const formato = texto(data, 12, 16);
  if (formato === 'VP8X') {
    return { ancho: 1 + (data[24] | (data[25] << 8) | (data[26] << 16)), alto: 1 + (data[27] | (data[28] << 8) | (data[29] << 16)) };
  }
  if (formato === 'VP8L') {
    if (data[20] !== 0x2f) return null;
    return { ancho: 1 + (((data[22] & 0x3f) << 8) | data[21]), alto: 1 + (((data[24] & 0x0f) << 10) | (data[23] << 2) | ((data[22] & 0xc0) >> 6)) };
  }
  if (formato === 'VP8 ') {
    // El cuadro empieza con la marca 9D 01 2A; después vienen el ancho y el alto en 14 bits.
    if (data[23] !== 0x9d || data[24] !== 0x01 || data[25] !== 0x2a) return null;
    return { ancho: (data[26] | (data[27] << 8)) & 0x3fff, alto: (data[28] | (data[29] << 8)) & 0x3fff };
  }
  return null;
}

/** El aviso cuando un sticker no mide lo que pide WhatsApp, en sencillo y con lo que hay que hacer. */
export const avisoDeTamano = (ancho: number, alto: number) =>
  `Este sticker mide ${ancho}×${alto} y WhatsApp pide exactamente ${LADO_STICKER}×${LADO_STICKER}. Cámbiale el tamaño a ${LADO_STICKER}×${LADO_STICKER} y vuelve a subirlo.`;

/**
 * Un sticker válido: WebP de verdad (se mira el contenido, no la extensión), no vacío y dentro del tope de su clase.
 * Un WebP es animado si su cabecera ampliada (VP8X) trae el indicador de animación.
 */
export function validarSticker(input: { mimeType: string; fileName?: string; data: Uint8Array }): { fileName: string; animado: boolean } {
  const tipo = input.mimeType.split(';')[0].trim().toLowerCase();
  if (tipo !== 'image/webp') throw new BadRequestException(MENSAJE_SOLO_WEBP);
  const { data } = input;
  if (data.byteLength === 0) throw new BadRequestException('El sticker está vacío');
  if (data.byteLength < 21 || texto(data, 0, 4) !== 'RIFF' || texto(data, 8, 12) !== 'WEBP') throw new BadRequestException(MENSAJE_SOLO_WEBP);
  const animado = texto(data, 12, 16) === 'VP8X' && (data[20] & 0x02) !== 0;
  const tope = animado ? MAX_STICKER_ANIMADO : MAX_STICKER_QUIETO;
  if (data.byteLength > tope) {
    throw new PayloadTooLargeException(`El sticker pesa demasiado: un sticker ${animado ? 'animado' : 'quieto'} puede pesar hasta ${tope / 1024} KB`);
  }
  const medidas = dimensionesWebp(data);
  if (!medidas) throw new BadRequestException(MENSAJE_SOLO_WEBP);
  if (medidas.ancho !== LADO_STICKER || medidas.alto !== LADO_STICKER) throw new BadRequestException(avisoDeTamano(medidas.ancho, medidas.alto));
  return { fileName: input.fileName?.trim() ? nombreSeguro(input.fileName, 'image/webp') : 'sticker.webp', animado };
}
