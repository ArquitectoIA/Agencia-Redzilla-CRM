import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { limiteDeGrabacion, validarGrabacion } from './attachment-rules.js';

/** Lo que el navegador graba: WebM (Chrome, Edge, Opera), OGG (Firefox) o MP4 (Safari). Todo se convierte después. */
const relleno = Array.from({ length: 32 }, () => 7);
const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...relleno]);
const OGG = Uint8Array.from([0x4f, 0x67, 0x67, 0x53, ...relleno]);
const MP4 = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...relleno]);
const EXE = Uint8Array.from([0x4d, 0x5a, 0x90, 0, ...relleno]);

describe('Grabaciones del navegador', () => {
  it('acepta WebM, OGG y MP4 con su contenido verdadero, también con el parámetro de códec', () => {
    expect(() => validarGrabacion({ mimeType: 'audio/webm', data: WEBM })).not.toThrow();
    expect(() => validarGrabacion({ mimeType: 'audio/webm;codecs=opus', data: WEBM })).not.toThrow();
    expect(() => validarGrabacion({ mimeType: 'audio/ogg; codecs=opus', data: OGG })).not.toThrow();
    expect(() => validarGrabacion({ mimeType: 'audio/mp4', data: MP4 })).not.toThrow();
  });

  it('rechaza un tipo que no es una grabación de audio (imagen, video, documento)', () => {
    for (const mimeType of ['image/png', 'video/webm', 'application/pdf', 'audio/mpeg', 'text/html']) {
      expect(() => validarGrabacion({ mimeType, data: WEBM })).toThrow(BadRequestException);
    }
  });

  it('rechaza un ejecutable disfrazado de grabación', () => {
    for (const mimeType of ['audio/webm', 'audio/ogg', 'audio/mp4']) expect(() => validarGrabacion({ mimeType, data: EXE })).toThrow(BadRequestException);
  });

  it('rechaza una grabación de un tipo con el contenido de otro', () => {
    expect(() => validarGrabacion({ mimeType: 'audio/webm', data: OGG })).toThrow(BadRequestException);
    expect(() => validarGrabacion({ mimeType: 'audio/ogg', data: WEBM })).toThrow(BadRequestException);
  });

  it('rechaza una grabación vacía y una de más de 16 MB', () => {
    expect(() => validarGrabacion({ mimeType: 'audio/webm', data: new Uint8Array(0) })).toThrow(BadRequestException);
    const grande = new Uint8Array(16 * 1024 * 1024 + 1);
    grande.set(WEBM);
    expect(() => validarGrabacion({ mimeType: 'audio/webm', data: grande })).toThrow(PayloadTooLargeException);
  });

  it('el límite de subida de una grabación es de 16 MB para los tipos que graba un navegador, y nulo para los demás', () => {
    expect(limiteDeGrabacion('audio/webm;codecs=opus')).toBe(16 * 1024 * 1024);
    expect(limiteDeGrabacion('audio/ogg')).toBe(16 * 1024 * 1024);
    expect(limiteDeGrabacion('audio/mp4')).toBe(16 * 1024 * 1024);
    expect(limiteDeGrabacion('image/png')).toBeNull();
    expect(limiteDeGrabacion('audio/mpeg')).toBeNull();
  });
});
