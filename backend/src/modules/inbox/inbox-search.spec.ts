import { condicionesDeBusqueda, fragmentoAlrededor } from './inbox-search.js';

/** P0-5: la búsqueda de la bandeja encuentra por nombre, teléfono, alias de la cuenta y cualquier mensaje. */
const clauses = (term: string) => condicionesDeBusqueda(term, 'acc-1').OR as Record<string, any>[];
const json = (term: string) => JSON.stringify(clauses(term));

describe('condicionesDeBusqueda', () => {
  it('busca por nombre de la persona y por nombre o número de la cuenta del canal, sin distinguir mayúsculas', () => {
    expect(clauses('laura')).toContainEqual({ person: { name: { contains: 'laura', mode: 'insensitive' } } });
    expect(clauses('ventas')).toContainEqual({
      channel: { OR: [{ name: { contains: 'ventas', mode: 'insensitive' } }, { displayIdentifier: { contains: 'ventas', mode: 'insensitive' } }] },
    });
  });

  it('busca en cualquier mensaje de la cuenta (no solo el último) y nunca en las notas internas', () => {
    expect(clauses('descuento')).toContainEqual({
      messages: { some: { accountId: 'acc-1', type: { not: 'NOTE' }, body: { contains: 'descuento', mode: 'insensitive' } } },
    });
  });

  it('ya no depende de la vista previa del último mensaje', () => {
    expect(json('hola')).not.toContain('lastMessagePreview');
  });

  it('con una sola letra solo busca por nombre y cuenta: leer todos los mensajes sería lento y poco útil', () => {
    expect(json('a')).not.toContain('"messages"');
    expect(json('a')).toContain('"person"');
  });

  it('un teléfono se busca por sus dígitos, con espacios, guiones o más', () => {
    expect(json('+57 300-123')).toContain('"contains":"57300123"');
    expect(json('300 123')).toContain('"contains":"300123"');
  });

  it('un texto con algún número no se confunde con un teléfono («5 sedes» no trae todo lo que tenga un 5)', () => {
    expect(json('5 sedes')).not.toContain('identifiers');
    expect(json('plan 2')).not.toContain('identifiers');
  });

  it('busca por el usuario de WhatsApp, con o sin la «@», sin distinguir mayúsculas', () => {
    const esperado = { person: { identifiers: { some: { type: 'WA_USERNAME', retiredAt: null, value: { contains: 'lagor1826', mode: 'insensitive' } } } } };
    expect(clauses('lagor1826')).toContainEqual(esperado);
    expect(clauses('@lagor1826')).toContainEqual(esperado);
    expect(clauses('@LaGor1826')).toContainEqual({ person: { identifiers: { some: { type: 'WA_USERNAME', retiredAt: null, value: { contains: 'LaGor1826', mode: 'insensitive' } } } } });
  });

  it('lo que no puede ser un usuario no busca usuarios: una letra, solo números o con espacios', () => {
    expect(json('a')).not.toContain('WA_USERNAME');
    expect(json('@a')).not.toContain('WA_USERNAME');
    expect(json('300123456')).not.toContain('WA_USERNAME');
    expect(json('plan basico')).not.toContain('WA_USERNAME');
    expect(json('@')).not.toContain('WA_USERNAME');
  });

  it('un número muy corto tampoco es un teléfono', () => {
    expect(json('57')).not.toContain('identifiers');
  });
});

describe('fragmentoAlrededor', () => {
  it('devuelve el mensaje entero si es corto', () => {
    expect(fragmentoAlrededor('Me pareció un poco caro, ¿hay descuento?', 'descuento')).toBe('Me pareció un poco caro, ¿hay descuento?');
  });

  it('recorta alrededor de lo encontrado y marca con puntos suspensivos lo que falta', () => {
    const largo = `${'inicio '.repeat(20)}el precio con descuento anual es mejor ${'final '.repeat(20)}`;
    const f = fragmentoAlrededor(largo, 'descuento');
    expect(f.startsWith('…')).toBe(true);
    expect(f.endsWith('…')).toBe(true);
    expect(f).toContain('descuento');
    expect(f.length).toBeLessThan(130);
  });

  it('no distingue mayúsculas y conserva las del mensaje', () => {
    expect(fragmentoAlrededor('Quiero un DESCUENTO ya', 'descuento')).toBe('Quiero un DESCUENTO ya');
  });

  it('junta saltos de línea y espacios repetidos', () => {
    expect(fragmentoAlrededor('línea uno\n\nlínea   dos descuento', 'descuento')).toBe('línea uno línea dos descuento');
  });

  it('si no encuentra el texto devuelve el principio del mensaje', () => {
    expect(fragmentoAlrededor('Hola, buen día', 'xyz')).toBe('Hola, buen día');
  });
});
