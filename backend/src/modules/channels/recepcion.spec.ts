import { codigoDePrueba, enlaceDeChat, esMensajeDePrueba, numeroDeChat, pruebaVigente, TEXTO_DE_PRUEBA, LIMITE_DE_PRUEBA_SEG } from './recepcion.js';

/** B3 · Reglas de la comprobación de recepción: número limpio, enlace de chat y reconocer el «hola» de prueba. */
describe('numeroDeChat', () => {
  it.each([
    ['+57 300 123 4567', '573001234567'],
    ['(+57) 300-123-4567', '573001234567'],
    ['  573001234567  ', '573001234567'],
    ['0057 300 123 4567', '573001234567'],
    ['+1 (415) 555-0100', '14155550100'],
  ])('limpia «%s»', (crudo, limpio) => {
    expect(numeroDeChat(crudo)).toBe(limpio);
  });

  it.each([[undefined], [null], [''], ['   '], ['sin número'], ['123'], ['1234567890123456']])('sin número usable (%s) devuelve null', (crudo) => {
    expect(numeroDeChat(crudo as never)).toBeNull();
  });
});

describe('enlaceDeChat', () => {
  it('abre el chat de WhatsApp con el texto ya escrito', () => {
    expect(enlaceDeChat('573001234567', 'hola 4821')).toBe('https://wa.me/573001234567?text=hola%204821');
  });

  it('sin texto es solo el chat', () => {
    expect(enlaceDeChat('573001234567')).toBe('https://wa.me/573001234567');
  });
});

describe('codigoDePrueba', () => {
  it('son cuatro cifras', () => {
    for (let i = 0; i < 200; i++) expect(codigoDePrueba()).toMatch(/^\d{4}$/);
  });
});

describe('esMensajeDePrueba', () => {
  const desde = '2026-12-19T10:00:00.000Z';
  const prueba = { codigo: '4821', desde, recibidaEn: null };

  it('reconoce «hola 4821» sin importar mayúsculas ni espacios', () => {
    expect(esMensajeDePrueba('Hola 4821', '2026-12-19T10:00:05.000Z', prueba)).toBe(true);
    expect(esMensajeDePrueba('  hola   4821 ', '2026-12-19T10:00:05.000Z', prueba)).toBe(true);
  });

  it('exige el código de esta prueba', () => {
    expect(esMensajeDePrueba('hola 1111', '2026-12-19T10:00:05.000Z', prueba)).toBe(false);
    expect(esMensajeDePrueba('hola', '2026-12-19T10:00:05.000Z', prueba)).toBe(false);
  });

  it('un mensaje anterior al botón no cuenta, pero se perdona la diferencia de reloj de unos segundos', () => {
    expect(esMensajeDePrueba('hola 4821', '2026-12-19T09:59:50.000Z', prueba)).toBe(false);
    expect(esMensajeDePrueba('hola 4821', '2026-12-19T09:59:57.000Z', prueba)).toBe(true);
  });

  it('pasado el tiempo límite no cuenta', () => {
    const tarde = new Date(Date.parse(desde) + (LIMITE_DE_PRUEBA_SEG + 1) * 1000).toISOString();
    expect(esMensajeDePrueba('hola 4821', tarde, prueba)).toBe(false);
  });

  it('una prueba ya confirmada reconoce el reenvío del mismo mensaje (Meta reintenta avisos)', () => {
    expect(esMensajeDePrueba('hola 4821', '2026-12-19T10:00:05.000Z', { ...prueba, recibidaEn: '2026-12-19T10:00:04.000Z' })).toBe(true);
  });

  it('sin texto o sin fecha válida no cuenta', () => {
    expect(esMensajeDePrueba(undefined, '2026-12-19T10:00:05.000Z', prueba)).toBe(false);
    expect(esMensajeDePrueba('hola 4821', 'ayer', prueba)).toBe(false);
  });
});

describe('pruebaVigente', () => {
  it('lee la prueba guardada en los ajustes del canal', () => {
    const p = { codigo: '4821', desde: '2026-12-19T10:00:00.000Z', recibidaEn: null };
    expect(pruebaVigente({ pruebaRecepcion: p })).toEqual(p);
  });

  it('ignora ajustes sin prueba o con datos rotos', () => {
    expect(pruebaVigente(null)).toBeNull();
    expect(pruebaVigente({})).toBeNull();
    expect(pruebaVigente({ pruebaRecepcion: { codigo: 12 } })).toBeNull();
  });
});

it('el texto de prueba empieza con «hola»', () => {
  expect(TEXTO_DE_PRUEBA('4821')).toBe('hola 4821');
});
