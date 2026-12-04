import { missingSlots, parseTemplate, renderTemplate, sendComponents } from './template-structure.js';

const body = (text: string) => ({ type: 'BODY', text });
const parse = (components: unknown[] | null, extra: { category?: string; body?: string; format?: string } = {}) =>
  parseTemplate({ category: extra.category ?? 'UTILITY', components, body: extra.body ?? '', parameterFormat: extra.format ?? 'POSITIONAL' });

describe('parseTemplate', () => {
  it('lee encabezado de texto, cuerpo, pie y nombres de botones, con los huecos en orden', () => {
    const t = parse([
      { type: 'HEADER', format: 'TEXT', text: 'Pedido {{1}}' },
      body('Hola {{2}}, tu pedido sale el {{1}}.'),
      { type: 'FOOTER', text: 'Redzilla' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Sí' }, { type: 'PHONE_NUMBER', text: 'Llamar', phone_number: '57300' }, { type: 'URL', text: 'Ver', url: 'https://x.co/a' }] },
    ]);
    expect(t.unsupported).toBeUndefined();
    expect(t).toMatchObject({ header: 'Pedido {{1}}', body: 'Hola {{2}}, tu pedido sale el {{1}}.', footer: 'Redzilla', buttons: ['Sí', 'Llamar', 'Ver'] });
    expect(t.slots.map((s) => s.key)).toEqual(['header.1', 'body.2', 'body.1']);
  });

  it('un hueco repetido se pide una sola vez', () => {
    expect(parse([body('{{nombre}}, {{nombre}} y {{fecha}}')], { format: 'NAMED' }).slots.map((s) => s.key)).toEqual(['body.nombre', 'body.fecha']);
  });

  it('una plantilla local (sin componentes) se lee del texto', () => {
    expect(parse(null, { body: 'Hola {{1}}, ¿seguimos?' }).slots.map((s) => s.key)).toEqual(['body.1']);
  });

  it.each([
    ['ubicación en el encabezado', [{ type: 'HEADER', format: 'LOCATION' }, body('a')], {}],
    ['enlace con dato variable', [body('a'), { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Ver', url: 'https://x.co/{{1}}' }] }], {}],
    ['botón de copiar código', [body('a'), { type: 'BUTTONS', buttons: [{ type: 'COPY_CODE', text: 'Copiar' }] }], {}],
    ['carrusel', [body('a'), { type: 'CAROUSEL' }], {}],
    ['autenticación', [body('a')], { category: 'AUTHENTICATION' }],
    ['sin cuerpo', [{ type: 'FOOTER', text: 'x' }], {}],
  ])('marca como no admitida: %s', (_name, components, extra) => {
    expect(parse(components, extra).unsupported).toEqual(expect.any(String));
  });
});

describe('render, huecos faltantes y componentes de envío', () => {
  const positional = parse([{ type: 'HEADER', format: 'TEXT', text: 'Pedido {{1}}' }, body('Hola {{2}}, sale el {{1}}.'), { type: 'FOOTER', text: 'Redzilla' }]);
  const values = { 'header.1': 'A-7', 'body.1': 'lunes', 'body.2': 'Ana' };

  it('arma el texto final que recibe el cliente', () => {
    expect(renderTemplate(positional, values)).toBe('Pedido A-7\n\nHola Ana, sale el lunes.\n\nRedzilla');
  });

  it('un valor vacío o en blanco cuenta como faltante', () => {
    expect(missingSlots(positional, { 'header.1': 'A', 'body.1': '  ' })).toEqual(['body.2', 'body.1']);
  });

  it('con huecos numerados envía los valores ordenados por número', () => {
    expect(sendComponents(positional, values, 'POSITIONAL')).toEqual([
      { type: 'header', parameters: [{ type: 'text', text: 'A-7' }] },
      { type: 'body', parameters: [{ type: 'text', text: 'lunes' }, { type: 'text', text: 'Ana' }] },
    ]);
  });

  it('con huecos con nombre envía parameter_name', () => {
    const t = parse([body('Hola {{nombre}}')], { format: 'NAMED' });
    expect(sendComponents(t, { 'body.nombre': 'Ana' }, 'NAMED')).toEqual([{ type: 'body', parameters: [{ type: 'text', parameter_name: 'nombre', text: 'Ana' }] }]);
  });

  it('sin huecos no envía componentes', () => {
    expect(sendComponents(parse([body('Hola')]), {}, 'POSITIONAL')).toBeUndefined();
  });
});

describe('encabezado con archivo', () => {
  const components = [{ type: 'HEADER', format: 'IMAGE' }, body('Hola {{1}}, mira')];
  it('sin archivo fijo se puede enviar, pero pide elegir el archivo en cada envío', () => {
    const t = parseTemplate({ category: 'MARKETING', components, body: '', parameterFormat: 'POSITIONAL' });
    expect(t).toMatchObject({ headerMedia: 'IMAGE', needsMedia: true });
    expect(t.unsupported).toBeUndefined();
  });
  it('con copia guardada se puede enviar y el archivo va primero', () => {
    const t = parseTemplate({ category: 'MARKETING', components, body: '', parameterFormat: 'POSITIONAL', hasMedia: true });
    expect(t.unsupported).toBeUndefined();
    expect(t.needsMedia).toBeUndefined();
    expect(sendComponents(t, { 'body.1': 'Ana' }, 'POSITIONAL', { kind: 'IMAGE', providerMediaId: 'M1' })).toEqual([
      { type: 'header', parameters: [{ type: 'image', image: { id: 'M1' } }] },
      { type: 'body', parameters: [{ type: 'text', text: 'Ana' }] },
    ]);
  });
  it('el documento lleva su nombre', () => {
    const t = parseTemplate({ category: 'UTILITY', components: [{ type: 'HEADER', format: 'DOCUMENT' }, body('Tu factura')], body: '', parameterFormat: 'POSITIONAL', hasMedia: true });
    expect(sendComponents(t, {}, 'POSITIONAL', { kind: 'DOCUMENT', providerMediaId: 'M2', fileName: 'factura.pdf' })).toEqual([
      { type: 'header', parameters: [{ type: 'document', document: { id: 'M2', filename: 'factura.pdf' } }] },
    ]);
  });
});
