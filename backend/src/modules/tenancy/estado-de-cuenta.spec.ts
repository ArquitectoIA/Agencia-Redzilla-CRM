import { describe, expect, it } from 'vitest';
import { estadoDeCuenta } from './estado-de-cuenta.js';

const ahora = new Date('2027-01-10T15:00:00.000Z');
const en = (dias: number) => new Date(ahora.getTime() + dias * 86_400_000);

describe('estado de la cuenta (A6)', () => {
  it('Demo con fecha por llegar está en prueba y cuenta los días que le quedan', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Demo', planVenceEl: en(3) }, ahora)).toEqual({ estado: 'EN_PRUEBA', diasRestantes: 3 });
  });

  it('un plan de pago con fecha por llegar está activo', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Básico', planVenceEl: en(20) }, ahora)).toEqual({ estado: 'ACTIVA', diasRestantes: 20 });
  });

  it('un día parcial cuenta como un día completo, igual que el contador de la prueba', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Básico', planVenceEl: new Date(ahora.getTime() + 3_600_000) }, ahora).diasRestantes).toBe(1);
  });

  it('con la fecha cumplida está vencida: bloqueada por falta de pago, con 0 días', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Básico', planVenceEl: ahora }, ahora)).toEqual({ estado: 'VENCIDA', diasRestantes: 0 });
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Demo', planVenceEl: en(-2) }, ahora)).toEqual({ estado: 'VENCIDA', diasRestantes: 0 });
  });

  it('sin fecha el plan está al día: activa, sin días que contar', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: 'Básico', planVenceEl: null }, ahora)).toEqual({ estado: 'ACTIVA', diasRestantes: null });
  });

  it('suspendida a mano manda sobre la fecha, aunque esté vencida', () => {
    expect(estadoDeCuenta({ status: 'SUSPENDED', plan: 'Básico', planVenceEl: en(10) }, ahora).estado).toBe('SUSPENDIDA');
    expect(estadoDeCuenta({ status: 'SUSPENDED', plan: 'Demo', planVenceEl: en(-1) }, ahora).estado).toBe('SUSPENDIDA');
  });

  it('el plan Demo se reconoce sin tildes ni mayúsculas', () => {
    expect(estadoDeCuenta({ status: 'ACTIVE', plan: ' DEMO ', planVenceEl: en(2) }, ahora).estado).toBe('EN_PRUEBA');
  });
});
