import { describe, expect, it } from 'vitest';
import { construirVisor, jsonSeguro } from './contacts-export-visor.js';

describe('visor de la exportación', () => {
  it('los datos van como JSON y un texto con </script> no puede romper la página', () => {
    const html = construirVisor({
      generado: '2026-12-11 10:00',
      contactos: [{ nombre: 'Ana </script><img src=x onerror=alert(1)>', telefono: '300', datos: [{ k: 'Correo', v: 'a@b.co' }], mensajes: [{ f: '2026-12-10 15:00', q: 'Ana', c: 'WhatsApp', e: 'in', t: '</script><script>alert(1)</script>' }] }],
    });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    // el único «</script>» que cierra es el de los dos bloques propios (datos y programa)
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('\\u003c/script\\u003e');
  });

  it('jsonSeguro escapa lo que puede cortar un <script>', () => {
    expect(jsonSeguro({ a: '<>&\u2028' })).toBe('{"a":"\\u003c\\u003e\\u0026\\u2028"}');
  });

  it('lleva buscador, lista y el archivo enlazado por ruta relativa', () => {
    const html = construirVisor({
      generado: 'hoy',
      contactos: [{ nombre: 'Ana', telefono: '300', datos: [], mensajes: [{ f: '2026-12-10 15:00', q: 'Ana', c: 'WhatsApp', e: 'in', t: '', a: { tipo: 'IMAGE', n: 'foto', r: 'Ana-300/imagenes/foto.jpg' } }] }],
    });
    expect(html).toContain('id="q"');
    expect(html).toContain('Ana-300/imagenes/foto.jpg');
  });
});
