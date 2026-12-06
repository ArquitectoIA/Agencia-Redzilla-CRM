import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { dimensionesWebp, MAX_STICKER_ANIMADO, MAX_STICKER_QUIETO, MENSAJE_SOLO_WEBP, validarSticker } from './sticker-rules.js';

/**
 * Un WebP mínimo con su cabecera real. `animado` pone el indicador de animación (VP8X); `formato` elige cómo se guarda el tamaño:
 * «VP8 » (con pérdida), «VP8L» (sin pérdida) o «VP8X» (cabecera ampliada). El tamaño por defecto es el que pide WhatsApp: 512×512.
 */
function webp(opts: { animado?: boolean; bytes?: number; ancho?: number; alto?: number; formato?: 'VP8 ' | 'VP8L'; alfa?: boolean; escala?: boolean } = {}) {
  const total = Math.max(opts.bytes ?? 64, 40);
  const ancho = opts.ancho ?? 512;
  const alto = opts.alto ?? 512;
  const data = new Uint8Array(total);
  data.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  data.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  if (opts.animado === undefined) {
    if (opts.formato === 'VP8L') {
      data.set([0x56, 0x50, 0x38, 0x4c], 12); // «VP8L»: sin pérdida
      data[20] = 0x2f;
      // Después de las medidas vienen «hay transparencia» (bit 28) y la versión: un sticker sin pérdida suele traer transparencia.
      const bits = ((ancho - 1) | ((alto - 1) << 14) | (opts.alfa ? 1 << 28 : 0)) >>> 0;
      data.set([bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, (bits >>> 24) & 0xff], 21);
    } else {
      data.set([0x56, 0x50, 0x38, 0x20], 12); // «VP8 »: quieto con pérdida, sin cabecera ampliada
      data.set([0x9d, 0x01, 0x2a], 23);
      // Los dos bits altos de cada medida son una escala que WhatsApp ignora.
      const escala = opts.escala ? 0xc000 : 0;
      data.set([ancho & 0xff, (ancho >> 8) | (escala >> 8), alto & 0xff, (alto >> 8) | (escala >> 8)], 26);
    }
  } else {
    data.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    data[20] = opts.animado ? 0x02 : 0x00;
    data.set([(ancho - 1) & 0xff, ((ancho - 1) >> 8) & 0xff, ((ancho - 1) >> 16) & 0xff, (alto - 1) & 0xff, ((alto - 1) >> 8) & 0xff, ((alto - 1) >> 16) & 0xff], 24);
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
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 40 }, () => 1)]);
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

  it('WhatsApp pide exactamente 512×512: un sticker de otro tamaño se rechaza diciendo cuánto mide y cuánto debe medir', () => {
    // El caso real: un sticker de 165×165 que Meta rechazó al enviarlo.
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ ancho: 165, alto: 165 }) })).toThrow(BadRequestException);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ ancho: 165, alto: 165 }) })).toThrow(/165×165.*512×512/);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ ancho: 512, alto: 511 }) })).toThrow(/512×511/);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ ancho: 256, alto: 512, animado: true }) })).toThrow(/256×512/);
    expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ ancho: 100, alto: 100, formato: 'VP8L' }) })).toThrow(/100×100/);
  });

  it('acepta los tres formatos de WebP cuando miden 512×512', () => {
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ formato: 'VP8L' }) }).animado).toBe(false);
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ animado: false }) }).animado).toBe(false);
    expect(validarSticker({ mimeType: 'image/webp', data: webp({ animado: true }) }).animado).toBe(true);
  });

  it('un WebP del que no se puede leer el tamaño no se acepta como sticker', () => {
    const roto = webp();
    roto.fill(0, 23, 26); // sin la marca de inicio del cuadro
    expect(() => validarSticker({ mimeType: 'image/webp', data: roto })).toThrow(BadRequestException);
  });

  describe('dimensionesWebp', () => {
    it('lee el tamaño de los tres formatos', () => {
      expect(dimensionesWebp(webp({ ancho: 165, alto: 130 }))).toEqual({ ancho: 165, alto: 130 });
      expect(dimensionesWebp(webp({ ancho: 300, alto: 20, formato: 'VP8L' }))).toEqual({ ancho: 300, alto: 20 });
      expect(dimensionesWebp(webp({ ancho: 512, alto: 512, animado: true }))).toEqual({ ancho: 512, alto: 512 });
      expect(dimensionesWebp(webp({ ancho: 16000, alto: 9000, animado: false }))).toEqual({ ancho: 16000, alto: 9000 });
    });
    it('un sin pérdida con transparencia sigue midiendo lo que mide (el bit de transparencia no se cuela en el alto)', () => {
      expect(dimensionesWebp(webp({ ancho: 512, alto: 512, formato: 'VP8L', alfa: true }))).toEqual({ ancho: 512, alto: 512 });
      expect(dimensionesWebp(webp({ ancho: 300, alto: 1100, formato: 'VP8L', alfa: true }))).toEqual({ ancho: 300, alto: 1100 });
      expect(dimensionesWebp(webp({ ancho: 16384, alto: 16384, formato: 'VP8L' }))).toEqual({ ancho: 16384, alto: 16384 });
      expect(() => validarSticker({ mimeType: 'image/webp', data: webp({ formato: 'VP8L', alfa: true }) })).not.toThrow();
    });
    it('un con pérdida con bits de escala mide lo mismo', () => {
      expect(dimensionesWebp(webp({ ancho: 512, alto: 512, escala: true }))).toEqual({ ancho: 512, alto: 512 });
    });
    it('los lienzos grandes de un VP8X se leen con sus 24 bits', () => {
      expect(dimensionesWebp(webp({ ancho: 70_000, alto: 80_000, animado: true }))).toEqual({ ancho: 70_000, alto: 80_000 });
    });
    it('un VP8L sin su firma, un VP8 sin su marca de cuadro o menos de 30 bytes no se leen', () => {
      const sinFirma = webp({ formato: 'VP8L' });
      sinFirma[20] = 0;
      expect(dimensionesWebp(sinFirma)).toBeNull();
      for (const i of [23, 24, 25]) {
        const sinMarca = webp();
        sinMarca[i] = 0;
        expect(dimensionesWebp(sinMarca)).toBeNull();
      }
      expect(dimensionesWebp(webp().subarray(0, 29))).toBeNull();
      expect(dimensionesWebp(webp().subarray(0, 30))).not.toBeNull();
    });
    it('devuelve nulo si no es un WebP legible', () => {
      expect(dimensionesWebp(new Uint8Array(10))).toBeNull();
      expect(dimensionesWebp(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...Array.from({ length: 40 }, () => 1)]))).toBeNull();
    });
  });
});
