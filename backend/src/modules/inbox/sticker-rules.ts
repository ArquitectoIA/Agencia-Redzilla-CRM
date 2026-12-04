import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { nombreSeguro } from './attachment-rules.js';

/** Topes de WhatsApp para un sticker (WebP): 100 KB si es quieto y 500 KB si es animado. Fuente: documentación de Meta (mensajes de sticker). */
export const MAX_STICKER_QUIETO = 100 * 1024;
export const MAX_STICKER_ANIMADO = 500 * 1024;
/** Lo más que puede pesar cualquier sticker: sirve para cortar la subida antes de leerla entera. */
export const MAX_STICKER_SUBIDA = MAX_STICKER_ANIMADO;

export const MENSAJE_SOLO_WEBP = 'Los stickers deben ser archivos WebP (.webp). Convierte tu imagen a WebP y vuelve a subirla.';

const texto = (data: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...data.subarray(desde, hasta));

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
  return { fileName: input.fileName?.trim() ? nombreSeguro(input.fileName, 'image/webp') : 'sticker.webp', animado };
}
