import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { MAX_STICKER_ANIMADO, MAX_STICKER_QUIETO, MENSAJE_SOLO_WEBP, validarSticker } from './sticker-rules.js';

/** Un WebP mínimo con su cabecera real; `animado` pone el indicador de animación de la cabecera ampliada (VP8X). */
function webp(opts: { animado?: boolean; bytes?: number } = {}) {
  const total = Math.max(opts.bytes ?? 64, 32);
  const data = new Uint8Array(total);
  data.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  data.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  if (opts.animado === undefined) data.set([0x56, 0x50, 0x38, 0x20], 12); // «VP8 »: quieto, sin cabecera ampliada
  else {
    data.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    data[20] = opts.animado ? 0x02 : 0x00;
  }
  return data;
}

describe('Reglas de un sticker', () => {
  it('acepta un WebP quieto y uno animado, con su nombre limpio', () => {
    expect(validarSticker({ mimeType: 'image/webp', fileName: 'gato feliz.webp', data: webp() })).toEqual({ fileName: 'gato feliz.webp', animado: false });
    expect(validarSticker({ mimeType: 'image/webp', fileName: 'baile.webp', data: webp({ animado: true }) })).toEqual({ fileName: 'baile.webp', animado: true });
    // Un VP8X sin el indicador de animación sigue siendo quieto.
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ animado: false }) })).toEqual({ fileName: 'sticker.webp', animado: false });
  });

  it('solo WebP: otro tipo se rechaza explicando que debe ser .webp', () => {
    for (const tipo of ['image/png', 'image/jpeg', 'image/gif', 'application/pdf', '']) {
      expect(() => validarSticker({ mimeType: tipo, data: webp() })).toThrow(MENSAJE_SOLO_WEBP);
    }
  });

  it('se mira el contenido, no el tipo declarado: un PNG con tipo «image/webp» se rechaza', () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(1)]);
    expect(() => validarSticker({ mimeType: 'image/webp', data: png })).toThrow(BadRequestException);
    expect(() => validarSticker({ mimeType: 'image/webp', data: png })).toThrow(MENSAJE_SOLO_WEBP);
    // RIFF sin «WEBP» (por ejemplo un WAV) tampoco.
    const wav = webp();
    wav.set([0x57, 0x41, 0x56, 0x45], 8);
    expect(() => validarSticker({ mimeType: 'image/webp', data: wav })).toThrow(BadRequestException);
  });

  it('vacío o más corto que una cabecera se rechaza', () => {
    expect(() => validarSticker({ mimeType: 'image/webp', data: new Uint8Array(0) })).toThrow(/vacío/);
    expect(() => validarSticker({ mimeType: 'image/webp', data: new Uint8Array(10) })).toThrow(BadRequestException);
  });

  it('el tope depende de la clase: 100 KB si es quieto, 500 KB si es animado, justo en el límite pasa', () => {
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ bytes: MAX_STICKER_QUIETO }) }).animado).toBe(false);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ bytes: MAX_STICKER_QUIETO + 1 }) })).toThrow(PayloadTooLargeException);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ bytes: MAX_STICKER_QUIETO + 1 }) })).toThrow(/quieto puede pesar hasta 100 KB/);
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ animado: true, bytes: MAX_STICKER_ANIMADO }) }).animado).toBe(true);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ animado: true, bytes: MAX_STICKER_ANIMADO + 1 }) })).toThrow(/animado puede pesar hasta 500 KB/);
  });
});
