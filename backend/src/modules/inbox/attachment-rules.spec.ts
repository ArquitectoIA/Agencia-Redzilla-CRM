import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { claseDeArchivo, limiteDeSubida, nombreSeguro, validarSubida } from './attachment-rules.js';

const bytes = (...b: number[]) => Uint8Array.from([...b, ...Array.from({ length: 64 }, () => 0)]);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const PDF = Uint8Array.from(Buffer.from('%PDF-1.7\n'));
const MP4 = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, ...Array.from({ length: 32 }, () => 0)]);
const OGG = Uint8Array.from(Buffer.from('OggS\0\u0002'));
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04);
const TEXTO = Uint8Array.from(Buffer.from('hola, esto es texto'));

describe('Qué archivos se pueden enviar por WhatsApp', () => {
  it('reconoce la clase de cada tipo permitido', () => {
    expect(claseDeArchivo('image/jpeg')).toBe('IMAGE');
    expect(claseDeArchivo('image/png')).toBe('IMAGE');
    expect(claseDeArchivo('video/mp4')).toBe('VIDEO');
    expect(claseDeArchivo('audio/ogg')).toBe('AUDIO');
    expect(claseDeArchivo('application/pdf')).toBe('DOCUMENT');
    expect(claseDeArchivo('IMAGE/JPEG; charset=x')).toBe('IMAGE');
  });
  it('rechaza lo que podría ejecutarse o WhatsApp no acepta', () => {
    for (const t of ['image/svg+xml', 'text/html', 'application/javascript', 'application/x-msdownload', 'image/gif', 'application/octet-stream', '']) {
      expect(claseDeArchivo(t), t).toBeNull();
    }
  });
  it('el límite sale de la clase: imagen 5 MB, audio y video 16 MB, documento 100 MB', () => {
    expect(limiteDeSubida('image/png')).toBe(5 * 1024 * 1024);
    expect(limiteDeSubida('audio/ogg')).toBe(16 * 1024 * 1024);
    expect(limiteDeSubida('video/mp4')).toBe(16 * 1024 * 1024);
    expect(limiteDeSubida('application/pdf')).toBe(100 * 1024 * 1024);
    expect(limiteDeSubida('text/html')).toBeNull();
  });
});

describe('Comprobar el archivo que se sube', () => {
  it('acepta un archivo cuyo contenido corresponde a lo que dice ser', () => {
    expect(validarSubida({ mimeType: 'image/jpeg', fileName: 'foto.jpg', data: JPEG })).toEqual({ kind: 'IMAGE', mimeType: 'image/jpeg', fileName: 'foto.jpg' });
    expect(validarSubida({ mimeType: 'image/png', data: PNG }).kind).toBe('IMAGE');
    expect(validarSubida({ mimeType: 'application/pdf', data: PDF }).kind).toBe('DOCUMENT');
    expect(validarSubida({ mimeType: 'video/mp4', data: MP4 }).kind).toBe('VIDEO');
    expect(validarSubida({ mimeType: 'audio/ogg', data: OGG }).kind).toBe('AUDIO');
    expect(validarSubida({ mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data: ZIP }).kind).toBe('DOCUMENT');
    expect(validarSubida({ mimeType: 'text/plain', data: TEXTO }).kind).toBe('DOCUMENT');
  });
  it('rechaza un «jpg» que en realidad es otra cosa', () => {
    expect(() => validarSubida({ mimeType: 'image/jpeg', data: PDF })).toThrow(BadRequestException);
    expect(() => validarSubida({ mimeType: 'application/pdf', data: JPEG })).toThrow(BadRequestException);
    expect(() => validarSubida({ mimeType: 'text/plain', data: bytes(0x00, 0x01, 0x02) })).toThrow(BadRequestException);
  });
  it('rechaza un archivo vacío y un tipo no permitido, con aviso claro', () => {
    expect(() => validarSubida({ mimeType: 'image/png', data: new Uint8Array() })).toThrow('vacío');
    expect(() => validarSubida({ mimeType: 'text/html', data: TEXTO })).toThrow('tipo de archivo');
  });
  it('rechaza lo que pasa del límite de su clase, y deja pasar justo el límite', () => {
    const justo = new Uint8Array(5 * 1024 * 1024);
    justo.set(PNG);
    expect(validarSubida({ mimeType: 'image/png', data: justo }).kind).toBe('IMAGE');
    const demas = new Uint8Array(5 * 1024 * 1024 + 1);
    demas.set(PNG);
    expect(() => validarSubida({ mimeType: 'image/png', data: demas })).toThrow(PayloadTooLargeException);
  });
});

describe('Nombre del archivo', () => {
  it('quita rutas y caracteres peligrosos y limita el largo', () => {
    expect(nombreSeguro('../../etc/passwd', 'application/pdf')).toBe('passwd');
    expect(nombreSeguro('C:\\temp\\catálogo 2026.pdf', 'application/pdf')).toBe('catálogo 2026.pdf');
    expect(nombreSeguro('a<b>"c|d?.pdf', 'application/pdf')).toBe('abcd.pdf');
    expect(nombreSeguro('x'.repeat(300) + '.pdf', 'application/pdf').length).toBeLessThanOrEqual(120);
  });
  it('sin nombre usa uno según el tipo', () => {
    expect(nombreSeguro(undefined, 'application/pdf')).toBe('archivo.pdf');
    expect(nombreSeguro('  ', 'image/png')).toBe('archivo.png');
  });
});
