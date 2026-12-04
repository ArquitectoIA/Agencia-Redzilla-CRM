import { BadRequestException } from '@nestjs/common';
import { nombreSeguro, validarSubida } from './attachment-rules.js';

/** El contenido real de cada tipo se comprueba: ninguno acepta cualquier cosa solo por llamarse así. */
const con = (...b: number[]) => Uint8Array.from([...b, ...Array.from({ length: 32 }, () => 7)]);
const texto = (s: string) => Uint8Array.from(Buffer.from(s, 'ascii'));
const ftyp = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, ...Array.from({ length: 32 }, () => 0)]);
const BASURA = Uint8Array.from(Buffer.from('MZ\u0090\u0000esto no es lo que dice ser'));

const CASOS: { tipo: string; bueno: Uint8Array; nombre: string }[] = [
  { tipo: 'image/jpeg', bueno: con(0xff, 0xd8, 0xff), nombre: 'JPEG' },
  { tipo: 'image/png', bueno: con(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), nombre: 'PNG' },
  { tipo: 'video/mp4', bueno: ftyp, nombre: 'MP4' },
  { tipo: 'video/3gpp', bueno: ftyp, nombre: '3GP' },
  { tipo: 'audio/mp4', bueno: ftyp, nombre: 'M4A' },
  { tipo: 'audio/ogg', bueno: texto('OggS\u0000\u0002'), nombre: 'OGG' },
  { tipo: 'audio/mpeg', bueno: texto('ID3\u0004'), nombre: 'MP3 con etiqueta' },
  { tipo: 'audio/aac', bueno: con(0xff, 0xf1), nombre: 'AAC' },
  { tipo: 'audio/amr', bueno: texto('#!AMR\n'), nombre: 'AMR' },
  { tipo: 'application/pdf', bueno: texto('%PDF-1.7'), nombre: 'PDF' },
  { tipo: 'application/msword', bueno: con(0xd0, 0xcf, 0x11, 0xe0), nombre: 'DOC' },
  { tipo: 'application/vnd.ms-excel', bueno: con(0xd0, 0xcf, 0x11, 0xe0), nombre: 'XLS' },
  { tipo: 'application/vnd.ms-powerpoint', bueno: con(0xd0, 0xcf, 0x11, 0xe0), nombre: 'PPT' },
  { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bueno: con(0x50, 0x4b, 0x03, 0x04), nombre: 'DOCX' },
  { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bueno: con(0x50, 0x4b, 0x03, 0x04), nombre: 'XLSX' },
  { tipo: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', bueno: con(0x50, 0x4b, 0x03, 0x04), nombre: 'PPTX' },
  { tipo: 'text/plain', bueno: texto('hola'), nombre: 'texto' },
  { tipo: 'text/csv', bueno: texto('a,b\n1,2'), nombre: 'CSV' },
];

describe('El contenido corresponde al tipo, uno por uno', () => {
  for (const c of CASOS) {
    it(`${c.nombre}: acepta el contenido verdadero y rechaza un ejecutable disfrazado`, () => {
      expect(() => validarSubida({ mimeType: c.tipo, data: c.bueno })).not.toThrow();
      // El «texto» no puede llevar bytes nulos; lo demás debe empezar con su firma. Un ejecutable de Windows no cumple ninguna.
      expect(() => validarSubida({ mimeType: c.tipo, data: BASURA })).toThrow(BadRequestException);
    });
  }
  it('MP3 también se acepta sin etiqueta, con su cabecera de cuadro', () => {
    expect(() => validarSubida({ mimeType: 'audio/mpeg', data: con(0xff, 0xfb) })).not.toThrow();
  });
  it('un MP3 que empieza con otros bytes se rechaza', () => {
    expect(() => validarSubida({ mimeType: 'audio/mpeg', data: con(0x41, 0x42) })).toThrow(BadRequestException);
  });
});

describe('Nombre del archivo: casos de borde', () => {
  it('un nombre largo conserva su extensión', () => {
    const n = nombreSeguro('x'.repeat(300) + '.pdf', 'application/pdf');
    expect(n.length).toBe(120);
    expect(n.endsWith('.pdf')).toBe(true);
  });
  it('quita también los dos puntos, el asterisco y los caracteres de control', () => {
    expect(nombreSeguro('a:b*c\u0001d\u001fe.txt', 'text/plain')).toBe('abcde.txt');
  });
  it('un nombre que queda solo en puntos usa el nombre por defecto', () => {
    expect(nombreSeguro('..', 'image/png')).toBe('archivo.png');
    expect(nombreSeguro('...', 'image/png')).toBe('archivo.png');
  });
});
