import { classifyImportedPhone, formatPhone, normalizePhone } from './phone.js';

describe('normalizePhone (Ley de Postel)', () => {
  it.each([
    ['+57 300 123 4567', '573001234567'],
    ['300.123.4567', '573001234567'],
    ['3001234567', '573001234567'],
    ['0057 300 123 4567', '573001234567'],
    ['+1 (415) 555-0100', '14155550100'],
  ])('%s → %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it('rechaza valores que no son teléfonos', () => {
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });

  it('formatea en bloques legibles', () => {
    expect(formatPhone('573001234567')).toBe('+57 300 123 4567');
  });
});

describe('classifyImportedPhone (cargas de archivo)', () => {
  const ok = (raw: string) => classifyImportedPhone(raw);
  it.each([
    ['3001234567', '573001234567'],
    ['+57 300 123 4567', '573001234567'],
    ['(300) 123-4567', '573001234567'],
    ['300.123.4567', '573001234567'],
    ['300\u00a0123\u00a04567', '573001234567'], // espacios duros
    ['3001234567.0', '573001234567'], // Excel guardó el número como decimal
    ['3001234567.00', '573001234567'],
    ['3.001234567E9', '573001234567'], // notación científica exacta
    ['3.001234567e+9', '573001234567'],
    ['573001234567', '573001234567'],
    ['0057 300 123 4567', '573001234567'],
    ['(+57) 300 123 4567', '573001234567'], // el + dentro del paréntesis
    ['(+57)3001234567', '573001234567'],
    ['6012345678', '6012345678'], // fijo de 10 dígitos que empieza por 6: no recibe el 57
  ])('%s → %s', (raw, phone) => expect(ok(raw)).toEqual({ kind: 'ok', phone }));

  it.each([
    ['3.0012345678E9'], // perdería un dígito
    ['3.0E30'], // enorme
    ['5.73001E+11'], // Excel ya redondeó: rellenar con ceros inventaría un teléfono
    ['5.73E+11'],
    ['3e9'],
    ['5.7300123456E11'],
    ['(300)+1234567'],
    ['300 123 4567 ext 12'],
    ['300abc4567'],
    ['3001234567-'.repeat(3) + 'x'],
    ['300+123+4567'],
    ['123'],
    ['-'],
    ['3001234567.5'],
    ['١٢٣٤٥٦٧٨٩٠'], // dígitos de otro alfabeto
  ])('%s → inválido', (raw) => expect(ok(raw)).toEqual({ kind: 'invalid' }));

  it.each([[''], ['   '], ['\u00a0'], [null], [undefined]])('vacío %j', (raw) => expect(classifyImportedPhone(raw as string)).toEqual({ kind: 'empty' }));
});

describe('classifyImportedPhone con país elegido (cargas de otros países)', () => {
  const con = (raw: string, country?: string) => classifyImportedPhone(raw, country);
  it.each([
    ['3001234567', '573001234567'], // sin 57
    ['573001234567', '573001234567'], // con 57
    ['+57 300 123 4567', '573001234567'], // con +57
    ['+573001234567', '573001234567'],
  ])('Colombia por defecto: %s → %s', (raw, phone) => expect(con(raw)).toEqual({ kind: 'ok', phone }));

  it.each([
    ['5512345678', '52', '525512345678'], // México sin código
    ['525512345678', '52', '525512345678'], // México con código
    ['+52 55 1234 5678', '57', '525512345678'], // con + manda el número, no el país elegido
    ['0052 55 1234 5678', '57', '525512345678'], // con 00 también
    ['4155550100', '1', '14155550100'], // Estados Unidos sin código
    ['14155550100', '1', '14155550100'],
    ['912345678', '56', '56912345678'], // Chile (9 dígitos)
    ['56912345678', '56', '56912345678'],
    ['999999999', '51', '51999999999'], // Perú
    ['91234567', '591', '59191234567'], // Bolivia (8)
  ])('%s con país %s → %s', (raw, country, phone) => expect(con(raw, country)).toEqual({ kind: 'ok', phone }));

  it('un número de otro país con su código no se confunde con el país elegido', () => {
    expect(con('34612345678', '52')).toEqual({ kind: 'ok', phone: '34612345678' });
  });

  it('demasiado corto o con letras sigue siendo inválido', () => {
    expect(con('1234567', '52')).toEqual({ kind: 'invalid' });
    expect(con('55 abc', '52')).toEqual({ kind: 'invalid' });
  });
});
