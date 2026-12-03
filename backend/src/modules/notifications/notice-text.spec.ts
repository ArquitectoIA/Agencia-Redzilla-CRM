import { describe, expect, it } from 'vitest';
import { MAX_NAME, MAX_PREVIEW, NO_TEXT, cleanText, contactLabel, previewOf } from './notice-text.js';

describe('cleanText (A13)', () => {
  it('deja una sola línea: quita saltos y espacios de más', () => {
    expect(cleanText('  hola\n\n  qué   tal\t', 100)).toBe('hola qué tal');
  });

  it('quita caracteres de control y de dirección del texto', () => {
    expect(cleanText('a\u0000b‮c​d', 100)).toBe('a b c d');
    expect(cleanText('⁦oculto⁩', 100)).toBe('oculto');
  });

  it('recorta con puntos suspensivos sin pasar del máximo', () => {
    const out = cleanText('x'.repeat(250), MAX_PREVIEW);
    expect([...out]).toHaveLength(MAX_PREVIEW);
    expect(out.endsWith('…')).toBe(true);
  });

  it('no corta un emoji por la mitad', () => {
    const out = cleanText('😀'.repeat(150), MAX_PREVIEW);
    expect([...out]).toHaveLength(MAX_PREVIEW);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it('un texto corto queda igual y nulo o vacío da vacío', () => {
    expect(cleanText('hola', 100)).toBe('hola');
    expect(cleanText(null, 100)).toBe('');
    expect(cleanText(undefined, 100)).toBe('');
  });
});

describe('previewOf (A13)', () => {
  it('un mensaje de texto muestra su texto', () => {
    expect(previewOf({ type: 'TEXT', body: 'Hola, quiero información' })).toBe('Hola, quiero información');
  });

  it('texto vacío o tipo que no se sabe mostrar: «Mensaje sin texto»', () => {
    expect(previewOf({ type: 'TEXT', body: '' })).toBe(NO_TEXT);
    expect(previewOf({ type: 'TEXT', body: null })).toBe(NO_TEXT);
    expect(previewOf({ type: 'UNSUPPORTED' })).toBe(NO_TEXT);
  });

  it('un interactivo con texto muestra el texto', () => {
    expect(previewOf({ type: 'INTERACTIVE', body: 'Quiero el plan anual' })).toBe('Quiero el plan anual');
  });

  it('foto y video: emoji y palabra, o emoji y su texto si lo tienen', () => {
    expect(previewOf({ type: 'IMAGE' })).toBe('📷 Foto');
    expect(previewOf({ type: 'IMAGE', body: 'Mira esto' })).toBe('📷 Mira esto');
    expect(previewOf({ type: 'VIDEO' })).toBe('🎥 Video');
    expect(previewOf({ type: 'VIDEO', body: 'Así quedó' })).toBe('🎥 Así quedó');
  });

  it('audio, documento, ubicación y sticker: emoji y palabra, sin duración', () => {
    expect(previewOf({ type: 'AUDIO' })).toBe('🎤 Audio');
    expect(previewOf({ type: 'AUDIO', body: 'x' })).toBe('🎤 Audio');
    expect(previewOf({ type: 'DOCUMENT', body: 'contrato.pdf' })).toBe('📄 Documento');
    expect(previewOf({ type: 'LOCATION' })).toBe('📍 Ubicación');
    expect(previewOf({ type: 'STICKER' })).toBe('🖼️ Sticker');
  });

  it('recorta el texto largo a 100 caracteres y limpia saltos de línea', () => {
    const out = previewOf({ type: 'TEXT', body: `${'a'.repeat(60)}\n${'b'.repeat(80)}` });
    expect([...out]).toHaveLength(MAX_PREVIEW);
    expect(out).not.toContain('\n');
  });
});

describe('contactLabel (A13)', () => {
  const phone = { type: 'PHONE', value: '573001234567' };
  const email = { type: 'EMAIL', value: 'maria@example.com' };

  it('nombre y teléfono', () => {
    expect(contactLabel({ name: 'María López', identifiers: [phone] })).toBe('María López · +57 300 123 4567');
  });

  it('sin nombre, solo el teléfono', () => {
    expect(contactLabel({ name: null, identifiers: [phone] })).toBe('+57 300 123 4567');
  });

  it('sin teléfono, el correo', () => {
    expect(contactLabel({ name: 'María', identifiers: [email] })).toBe('María · maria@example.com');
    expect(contactLabel({ name: null, identifiers: [email] })).toBe('maria@example.com');
  });

  it('prefiere el teléfono al correo', () => {
    expect(contactLabel({ name: null, identifiers: [email, phone] })).toBe('+57 300 123 4567');
  });

  it('ignora un teléfono que la persona dejó de usar', () => {
    expect(contactLabel({ name: 'María', identifiers: [{ ...phone, retiredAt: new Date() }, email] })).toBe('María · maria@example.com');
  });

  it('un identificador que no sirve para reconocerla a simple vista (usuario de Instagram, visita) no se muestra', () => {
    expect(contactLabel({ name: 'María', identifiers: [{ type: 'IGSID', value: '17841400000000000' }] })).toBe('María');
    expect(contactLabel({ name: null, identifiers: [{ type: 'VISIT_ID', value: 'v_123' }] })).toBe('Contacto sin nombre');
  });

  it('sin nada: «Contacto sin nombre»', () => {
    expect(contactLabel({ name: null, identifiers: [] })).toBe('Contacto sin nombre');
    expect(contactLabel(null)).toBe('Contacto sin nombre');
    expect(contactLabel(undefined)).toBe('Contacto sin nombre');
  });

  it('un teléfono de otro país se muestra con +', () => {
    expect(contactLabel({ identifiers: [{ type: 'PHONE', value: '34600111222' }] })).toBe('+34600111222');
  });

  it('limpia y recorta el nombre', () => {
    const label = contactLabel({ name: `  Ma\nría‮ ${'z'.repeat(100)}`, identifiers: [phone] });
    expect(label).not.toMatch(/[\n‮]/);
    expect([...label.split(' · ')[0]!]).toHaveLength(MAX_NAME);
  });
});
