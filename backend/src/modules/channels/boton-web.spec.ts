import { describe, expect, it } from 'vitest';
import { codigoDelBoton, escaparHtml, MENSAJE_MAX, normalizarMensaje } from './boton-web.js';

/** E4 · El código que el cliente pega en su sitio: solo número y mensaje, y un texto raro nunca lo rompe. */
describe('escaparHtml', () => {
  it('apaga todo lo que cierra o abre un atributo o una etiqueta', () => {
    expect(escaparHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
});

describe('normalizarMensaje', () => {
  it('quita espacios de sobra y respeta saltos de línea', () => {
    expect(normalizarMensaje('  Hola,\n\n  quiero info  ')).toBe('Hola,\n\n  quiero info');
  });
  it('sin texto da vacío', () => {
    expect(normalizarMensaje(undefined)).toBe('');
    expect(normalizarMensaje('   ')).toBe('');
  });
  it('corta en el tope', () => {
    expect(normalizarMensaje('a'.repeat(MENSAJE_MAX + 50))).toHaveLength(MENSAJE_MAX);
  });
  it('quita caracteres de control', () => {
    expect(normalizarMensaje('hola\u0000\u0007 mundo')).toBe('hola mundo');
  });
});

describe('codigoDelBoton', () => {
  it('sin mensaje el enlace abre el chat a secas', () => {
    const r = codigoDelBoton('573001234567', '');
    expect(r.enlace).toBe('https://wa.me/573001234567');
    expect(r.html).toContain('href="https://wa.me/573001234567"');
  });

  it('el mensaje va codificado en el enlace y el enlace escapado en el HTML', () => {
    const r = codigoDelBoton('573001234567', 'Hola "Redzy" & <b>más</b> it\'s');
    expect(r.enlace).toBe(`https://wa.me/573001234567?text=${encodeURIComponent('Hola "Redzy" & <b>más</b> it\'s')}`);
    // El atributo href no se puede cerrar ni abrir etiquetas desde el texto del cliente.
    const href = /href="([^"]*)"/.exec(r.html)![1]!;
    expect(href).not.toMatch(/["'<>]/);
    expect(r.html.match(/"/g)!.length % 2).toBe(0);
    expect(r.html).not.toContain('<b>');
  });

  it('un intento de salirse del atributo queda como texto inofensivo', () => {
    const r = codigoDelBoton('573001234567', '"><script>alert(1)</script>');
    expect(r.html).not.toContain('<script');
    expect(r.html.match(/<a /g)).toHaveLength(1);
    expect(r.html.match(/<\/a>/g)).toHaveLength(1);
  });

  it('solo lleva el número y el mensaje: nada interno', () => {
    const r = codigoDelBoton('573001234567', 'Hola');
    expect(r.html).not.toMatch(/token|secret|clave|accountId|channel|[0-9a-f]{8}-[0-9a-f]{4}/i);
    expect(r.html).toMatch(/rel="noopener noreferrer"/);
    expect(r.html).toMatch(/target="_blank"/);
  });

  it('el botón mide al menos 44 px y tiene contraste alto', () => {
    const r = codigoDelBoton('573001234567', '');
    expect(r.html).toMatch(/min-height:\s*44px/);
    expect(r.html).toMatch(/background:\s*#075e54/i);
    expect(r.html).toMatch(/color:\s*#ffffff/i);
  });
});
