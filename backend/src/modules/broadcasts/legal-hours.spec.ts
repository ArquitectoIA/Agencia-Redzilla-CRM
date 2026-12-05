import { isOpen, nextOpen, type HolidayCalendar } from './legal-hours.js';

/** Hora de Bogotá (UTC-5, sin horario de verano) escrita como se lee en el reloj. */
const bogota = (iso: string) => new Date(`${iso}:00-05:00`);
const at = (d: Date | null) => (d ? new Date(d.getTime() - 5 * 3_600_000).toISOString().slice(0, 16) : null);

// Calendario de 2026: lunes 7 de diciembre es día corriente; martes 8 y viernes 25 son festivos.
const calendar: HolidayCalendar = { dates: new Set(['2026-12-08', '2026-12-25', '2027-01-01', '2027-01-11']), coveredThrough: '2027-12-31' };

describe('horario legal: ¿está abierto?', () => {
  it.each([
    ['2026-12-01T06:59', false], // martes
    ['2026-12-01T07:00', true],
    ['2026-12-01T18:59', true],
    ['2026-12-01T19:00', false],
    ['2026-12-05T07:59', false], // sábado
    ['2026-12-05T08:00', true],
    ['2026-12-05T14:59', true],
    ['2026-12-05T15:00', false],
    ['2026-12-06T10:00', false], // domingo
    ['2026-12-08T10:00', false], // festivo entre semana
    ['2026-12-07T07:00', true], // lunes
    ['2026-12-04T18:59', true], // viernes
  ])('%s → %s', (when, open) => {
    expect(isOpen(bogota(when), calendar)).toBe(open);
  });

  it('un festivo que cae en sábado también cierra', () => {
    expect(isOpen(bogota('2026-12-12T10:00'), { ...calendar, dates: new Set(['2026-12-12']) })).toBe(false);
  });

  it('la fecha se mira en hora de Bogotá, no en la del servidor', () => {
    // 23:30 del lunes en Bogotá ya es martes 04:30 en UTC: sigue siendo lunes, y está cerrado por la hora.
    expect(isOpen(new Date('2026-12-08T04:30:00Z'), calendar)).toBe(false);
    // 07:00 del miércoles 9 en Bogotá es 12:00 UTC: abierto.
    expect(isOpen(new Date('2026-12-09T12:00:00Z'), calendar)).toBe(true);
    // 19:30 del lunes 7 en Bogotá es martes 8 (festivo) 00:30 UTC: cerrado por la hora, no por el festivo.
    expect(isOpen(new Date('2026-12-08T00:30:00Z'), calendar)).toBe(false);
    // 08:00 del martes 8 (festivo) en Bogotá es 13:00 UTC del mismo día: cerrado por festivo.
    expect(isOpen(new Date('2026-12-08T13:00:00Z'), calendar)).toBe(false);
  });

  it('pasado el último día con festivos cargados no se da por abierto', () => {
    expect(isOpen(bogota('2027-12-31T10:00'), calendar)).toBe(true); // viernes, último día cubierto
    expect(isOpen(bogota('2028-01-03T10:00'), calendar)).toBe(false); // lunes sin calendario cargado
  });
});

describe('horario legal: siguiente momento permitido', () => {
  it.each([
    ['2026-12-01T10:15', '2026-12-01T10:15'], // abierto: el mismo instante
    ['2026-12-01T06:59', '2026-12-01T07:00'], // antes de abrir, mismo día
    ['2026-12-01T19:00', '2026-12-02T07:00'], // al cierre: mañana
    ['2026-12-04T19:00', '2026-12-05T08:00'], // viernes → sábado 08:00
    ['2026-12-05T07:59', '2026-12-05T08:00'], // sábado antes de abrir
    ['2026-12-05T15:00', '2026-12-07T07:00'], // sábado al cierre → lunes 07:00
    ['2026-12-06T12:00', '2026-12-07T07:00'], // domingo → lunes
    ['2026-12-07T19:00', '2026-12-09T07:00'], // lunes al cierre, martes festivo → miércoles
    ['2026-12-24T19:30', '2026-12-26T08:00'], // jueves; viernes 25 festivo → sábado 08:00
    ['2026-12-31T19:00', '2027-01-02T08:00'], // jueves; viernes 1 festivo → sábado 08:00
  ])('%s → %s', (when, expected) => {
    expect(at(nextOpen(bogota(when), calendar))).toBe(expected);
  });

  it('sábado al cierre con lunes festivo continúa el martes', () => {
    expect(at(nextOpen(bogota('2027-01-09T15:00'), calendar))).toBe('2027-01-12T07:00');
  });

  it('conserva segundos cuando ya está abierto y abre en punto cuando no', () => {
    const open = new Date('2026-12-01T15:15:42.123Z');
    expect(nextOpen(open, calendar)).toEqual(open);
    expect(nextOpen(new Date('2026-12-01T11:59:59.999Z'), calendar)!.toISOString()).toBe('2026-12-01T12:00:00.000Z');
  });

  it('si no queda ningún día permitido dentro del calendario cargado, no inventa uno', () => {
    expect(nextOpen(bogota('2027-12-31T19:00'), calendar)).toBeNull();
    expect(nextOpen(bogota('2028-03-01T10:00'), calendar)).toBeNull();
  });

  it('lo que devuelve siempre está abierto', () => {
    for (let h = 0; h < 24 * 21; h += 5) {
      const next = nextOpen(new Date(bogota('2026-12-01T00:00').getTime() + h * 3_600_000 + 17 * 60_000), calendar)!;
      expect(isOpen(next, calendar)).toBe(true);
    }
  });
});
