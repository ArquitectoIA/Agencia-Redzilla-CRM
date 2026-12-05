import { verdict } from './batch-health.js';

const done = { rejected131049: 0, unresolved: 0, minutesSinceSent: 20 };

describe('salud de una tanda', () => {
  it('D27: tanda de prueba de 50 — 5 fallidos sigue, 6 pausa', () => {
    expect(verdict({ size: 50, failed: 5, ...done })).toBe('OK');
    expect(verdict({ size: 50, failed: 6, ...done })).toBe('PAUSE');
  });

  it('D51: tanda de 200 — 20 fallidos sigue, 21 pausa', () => {
    expect(verdict({ size: 200, failed: 20, ...done })).toBe('OK');
    expect(verdict({ size: 200, failed: 21, ...done })).toBe('PAUSE');
  });

  it('D51: los 131049 no cuentan como fallos y salen del total', () => {
    // 20 fallos sobre 200 sería 10 % justo; sin los 10 de 131049 son 20 de 190: pasa del 10 %.
    expect(verdict({ size: 200, failed: 20, rejected131049: 10, unresolved: 0, minutesSinceSent: 20 })).toBe('PAUSE');
    expect(verdict({ size: 200, failed: 19, rejected131049: 10, unresolved: 0, minutesSinceSent: 20 })).toBe('OK');
    expect(verdict({ size: 50, failed: 0, rejected131049: 30, unresolved: 0, minutesSinceSent: 20 })).toBe('OK');
  });

  it('espera mientras falten resultados y no hayan pasado 15 minutos', () => {
    expect(verdict({ size: 50, failed: 0, rejected131049: 0, unresolved: 10, minutesSinceSent: 14 })).toBe('WAIT');
    expect(verdict({ size: 50, failed: 49, rejected131049: 0, unresolved: 1, minutesSinceSent: 14.9 })).toBe('WAIT');
  });

  it('a los 15 minutos decide: los que no tienen resultado cuentan como no fallidos', () => {
    expect(verdict({ size: 50, failed: 0, rejected131049: 0, unresolved: 10, minutesSinceSent: 15 })).toBe('OK');
    expect(verdict({ size: 50, failed: 5, rejected131049: 0, unresolved: 10, minutesSinceSent: 15 })).toBe('OK');
    expect(verdict({ size: 50, failed: 6, rejected131049: 0, unresolved: 10, minutesSinceSent: 15 })).toBe('PAUSE');
  });

  it('con todos los resultados decide de inmediato, sin esperar los 15 minutos', () => {
    expect(verdict({ size: 50, failed: 6, rejected131049: 0, unresolved: 0, minutesSinceSent: 1 })).toBe('PAUSE');
    expect(verdict({ size: 50, failed: 5, rejected131049: 0, unresolved: 0, minutesSinceSent: 1 })).toBe('OK');
  });

  it('una tanda donde todo fue 131049, o vacía, no pausa', () => {
    expect(verdict({ size: 50, failed: 0, rejected131049: 50, unresolved: 0, minutesSinceSent: 1 })).toBe('OK');
    expect(verdict({ size: 0, failed: 0, rejected131049: 0, unresolved: 0, minutesSinceSent: 1 })).toBe('OK');
  });

  it('tanda pequeña: un fallo entre 5 pasa del 10 %', () => {
    expect(verdict({ size: 5, failed: 1, ...done })).toBe('PAUSE');
    expect(verdict({ size: 10, failed: 1, ...done })).toBe('OK');
  });
});
