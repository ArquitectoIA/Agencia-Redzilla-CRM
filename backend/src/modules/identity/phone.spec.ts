import { formatPhone, normalizePhone } from './phone.js';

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
