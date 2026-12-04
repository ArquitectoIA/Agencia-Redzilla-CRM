import { checkMediaFile, cleanFileName, draftComponents, headerMediaKind, normalizeTemplateName, validateDraft, validateTemplateName, type TemplateDraft } from './template-draft.js';

const draft = (over: Partial<TemplateDraft> = {}): TemplateDraft => ({ category: 'UTILITY', body: 'Hola {{1}}, tu pedido {{2}} va en camino.', examples: ['Ana', 'A-123'], buttons: [], ...over });

describe('nombre de la plantilla', () => {
  it('lo deja como Meta lo acepta', () => {
    expect(normalizeTemplateName('  Promoción de Navidad 2026! ')).toBe('promocion_de_navidad_2026');
  });
  it.each([
    ['', 'Escribe'],
    ['Con Mayúsculas', 'minúsculas'],
    ['a'.repeat(513), '512'],
  ])('rechaza %j', (name, reason) => expect(validateTemplateName(name)).toContain(reason));
  it('acepta uno válido', () => expect(validateTemplateName('pedido_enviado_2')).toBeNull());
});

describe('validateDraft', () => {
  it('acepta un borrador completo', () => {
    expect(
      validateDraft(
        draft({
          header: { type: 'TEXT', text: 'Pedido {{1}}', example: 'A-123' },
          footer: 'Redzilla',
          buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }, { type: 'URL', text: 'Ver pedido', url: 'https://redzilla.co/pedidos' }, { type: 'PHONE_NUMBER', text: 'Llamar', phone: '+57 300 123 4567' }],
        }),
      ),
    ).toEqual([]);
  });

  it.each<[string, Partial<TemplateDraft>, string]>([
    ['cuerpo vacío', { body: '  ', examples: [] }, 'Escribe el texto'],
    ['cuerpo largo', { body: 'a'.repeat(1025), examples: [] }, '1024'],
    ['huecos con salto', { body: 'Hola {{1}} y {{3}} fin', examples: ['a', 'b'] }, 'en orden y sin saltos'],
    ['huecos desordenados', { body: 'Hola {{2}} y {{1}} fin', examples: ['a', 'b'] }, 'en orden y sin saltos'],
    ['hueco con nombre', { body: 'Hola {{nombre}} fin', examples: ['a'] }, 'numerados'],
    ['falta un ejemplo', { examples: ['Ana', ' '] }, 'ejemplo del dato {{2}}'],
    ['empieza con un dato', { body: '{{1}} hola', examples: ['a'] }, 'empezar ni terminar'],
    ['termina con un dato', { body: 'hola {{1}}', examples: ['a'] }, 'empezar ni terminar'],
    ['encabezado largo', { header: { type: 'TEXT', text: 'a'.repeat(61) } }, '60'],
    ['encabezado con dos datos', { header: { type: 'TEXT', text: '{{1}} y {{2}}', example: 'a' } }, 'un solo dato'],
    ['encabezado sin ejemplo', { header: { type: 'TEXT', text: 'Pedido {{1}}' } }, 'ejemplo del dato del encabezado'],
    ['pie largo', { footer: 'a'.repeat(61) }, 'pie admite'],
    ['pie con dato', { footer: 'Hola {{1}}' }, 'pie no admite'],
    ['once botones', { buttons: Array.from({ length: 11 }, (_, i) => ({ type: 'QUICK_REPLY' as const, text: `b${i}` })) }, 'hasta 10 botones'],
    ['tres enlaces', { buttons: [1, 2, 3].map((i) => ({ type: 'URL' as const, text: `e${i}`, url: 'https://a.co/x' })) }, '2 botones de enlace'],
    ['dos llamadas', { buttons: [1, 2].map((i) => ({ type: 'PHONE_NUMBER' as const, text: `l${i}`, phone: '+573001234567' })) }, 'un solo botón de llamada'],
    [
      'respuestas rápidas separadas',
      { buttons: [{ type: 'QUICK_REPLY', text: 'a' }, { type: 'URL', text: 'b', url: 'https://a.co/x' }, { type: 'QUICK_REPLY', text: 'c' }] },
      'deben ir juntas',
    ],
    ['botón sin texto', { buttons: [{ type: 'QUICK_REPLY', text: ' ' }] }, 'no tiene texto'],
    ['botón largo', { buttons: [{ type: 'QUICK_REPLY', text: 'a'.repeat(26) }] }, '25 caracteres'],
    ['enlace sin https', { buttons: [{ type: 'URL', text: 'Ver', url: 'redzilla.co' }] }, 'https://'],
    ['enlace variable', { buttons: [{ type: 'URL', text: 'Ver', url: 'https://a.co/{{1}}' }] }, 'fijo'],
    ['teléfono inválido', { buttons: [{ type: 'PHONE_NUMBER', text: 'Llamar', phone: 'abc' }] }, 'indicativo'],
    ['botones repetidos', { buttons: [{ type: 'QUICK_REPLY', text: 'Sí' }, { type: 'QUICK_REPLY', text: 'sí' }] }, 'mismo texto'],
  ])('rechaza: %s', (_name, over, reason) => {
    expect(validateDraft(draft(over)).join(' | ')).toContain(reason);
  });

  it('un hueco repetido cuenta una sola vez', () => {
    expect(validateDraft(draft({ body: 'Hola {{1}}, sí, {{1}}. Adiós', examples: ['Ana'] }))).toEqual([]);
  });
});

describe('draftComponents', () => {
  it('arma cada parte en la forma de Meta', () => {
    const components = draftComponents(
      draft({
        header: { type: 'TEXT', text: 'Pedido {{1}}', example: 'A-123' },
        footer: ' Redzilla ',
        buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }, { type: 'URL', text: 'Ver', url: 'https://redzilla.co/p' }, { type: 'PHONE_NUMBER', text: 'Llamar', phone: '+57 (300) 123-4567' }],
      }),
    );
    expect(components).toEqual([
      { type: 'HEADER', format: 'TEXT', text: 'Pedido {{1}}', example: { header_text: ['A-123'] } },
      { type: 'BODY', text: 'Hola {{1}}, tu pedido {{2}} va en camino.', example: { body_text: [['Ana', 'A-123']] } },
      { type: 'FOOTER', text: 'Redzilla' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Recibido' }, { type: 'URL', text: 'Ver', url: 'https://redzilla.co/p' }, { type: 'PHONE_NUMBER', text: 'Llamar', phone_number: '+573001234567' }] },
    ]);
  });

  it('sin huecos no manda ejemplos; el archivo va como muestra', () => {
    expect(draftComponents(draft({ header: { type: 'IMAGE' }, body: 'Hola', examples: [] }), 'HANDLE-1')).toEqual([
      { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE-1'] } },
      { type: 'BODY', text: 'Hola' },
    ]);
  });
});

describe('archivo del encabezado', () => {
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  const pdf = new TextEncoder().encode('%PDF-1.7 ...');
  const mp4 = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

  it('reconoce el tipo real', () => {
    expect(checkMediaFile('IMAGE', jpg)).toEqual({ ok: true, mimeType: 'image/jpeg' });
    expect(checkMediaFile('IMAGE', png)).toEqual({ ok: true, mimeType: 'image/png' });
    expect(checkMediaFile('DOCUMENT', pdf)).toEqual({ ok: true, mimeType: 'application/pdf' });
    expect(checkMediaFile('VIDEO', mp4)).toEqual({ ok: true, mimeType: 'video/mp4' });
  });

  it('rechaza un archivo que no es lo que dice ser, vacío o muy grande', () => {
    expect(checkMediaFile('IMAGE', pdf)).toMatchObject({ ok: false, reason: expect.stringContaining('JPG o PNG') });
    expect(checkMediaFile('DOCUMENT', new TextEncoder().encode('<html>'))).toMatchObject({ ok: false });
    expect(checkMediaFile('IMAGE', new Uint8Array())).toMatchObject({ ok: false, reason: expect.stringContaining('vacío') });
    const justa = new Uint8Array(5 * 1024 * 1024);
    justa.set(jpg);
    expect(checkMediaFile('IMAGE', justa)).toEqual({ ok: true, mimeType: 'image/jpeg' });
    const grande = new Uint8Array(5 * 1024 * 1024 + 1);
    grande.set(jpg);
    expect(checkMediaFile('IMAGE', grande)).toMatchObject({ ok: false, reason: expect.stringContaining('5 MB') });
  });

  it('limpia el nombre: sin rutas, sin caracteres invisibles o que voltean el texto, y con repuesto', () => {
    expect(cleanFileName('C:\\fotos\\../promo.jpg', 'imagen')).toBe('promo.jpg');
    expect(cleanFileName('factura\u202Egpj.exe', 'imagen')).toBe('facturagpj.exe');
    expect(cleanFileName('a\u200Bb\u2066c\u2069\uFEFF.pdf', 'documento.pdf')).toBe('abc.pdf');
    expect(cleanFileName('\u202E\u200F', 'imagen')).toBe('imagen');
    expect(cleanFileName('a\u0085\u009f\u061c\u2028\u202a\u2060b.pdf', 'documento.pdf')).toBe('ab.pdf');
    // Los que unen letras o emojis se conservan: no engañan y hay nombres que los necesitan.
    expect(cleanFileName('fam\u200dilia\u200c.png', 'imagen')).toBe('fam\u200dilia\u200c.png');
    expect(cleanFileName('lista-de_precios (2026) año.pdf', 'documento.pdf')).toBe('lista-de_precios (2026) año.pdf');
    expect(cleanFileName('x'.repeat(200) + '.png', 'imagen')).toHaveLength(120);
  });

  it('lee qué archivo pide una plantilla', () => {
    expect(headerMediaKind([{ type: 'HEADER', format: 'video' }, { type: 'BODY', text: 'a' }])).toBe('VIDEO');
    expect(headerMediaKind([{ type: 'HEADER', format: 'TEXT', text: 'a' }])).toBeNull();
    expect(headerMediaKind([{ type: 'HEADER', format: 'LOCATION' }])).toBeNull();
    expect(headerMediaKind(null)).toBeNull();
  });
});
