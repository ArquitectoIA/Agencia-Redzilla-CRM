import { describe, expect, it } from 'vitest';
import { periodoDePago, sumarMeses } from './suscripcion.js';

const d = (s: string) => new Date(`${s}T12:00:00.000Z`);

describe('sumarMeses', () => {
  it('suma un mes al mismo día', () => expect(sumarMeses(d('2027-01-15'), 1)).toEqual(d('2027-02-15')));
  it('si el mes siguiente es más corto, cae en su último día', () => {
    expect(sumarMeses(d('2027-01-31'), 1)).toEqual(d('2027-02-28'));
    expect(sumarMeses(d('2028-01-31'), 1)).toEqual(d('2028-02-29'));
  });
  it('pasa de año', () => expect(sumarMeses(d('2026-12-20'), 1)).toEqual(d('2027-01-20')));
});

describe('periodoDePago', () => {
  const ahora = d('2027-03-10');
  it('la demo pasa a Básico y cuenta un mes desde hoy, aunque le queden días de demo', () => {
    expect(periodoDePago({ plan: 'Demo', planVenceEl: d('2027-03-12') }, 1, ahora)).toEqual({ plan: 'Básico', desde: ahora, hasta: d('2027-04-10') });
  });
  it('«demo» escrito con otras mayúsculas o espacios también es demo', () => {
    expect(periodoDePago({ plan: ' DEMO ', planVenceEl: null }, 1, ahora).plan).toBe('Básico');
  });
  it('un plan al día se renueva desde su fecha de corte, sin perder días ya pagados', () => {
    expect(periodoDePago({ plan: 'Profesional', planVenceEl: d('2027-03-20') }, 1, ahora)).toEqual({ plan: 'Profesional', desde: d('2027-03-20'), hasta: d('2027-04-20') });
  });
  it('un plan vencido o sin fecha cuenta desde hoy y conserva su nombre', () => {
    expect(periodoDePago({ plan: 'Básico', planVenceEl: d('2027-03-01') }, 1, ahora)).toEqual({ plan: 'Básico', desde: ahora, hasta: d('2027-04-10') });
    expect(periodoDePago({ plan: 'Básico', planVenceEl: null }, 1, ahora).desde).toEqual(ahora);
  });
});
