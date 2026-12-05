import { desplazamientoDeDemo, FRESCURA_DEMO_MS, TOLERANCIA_DEMO_MS } from './refrescar-demo.js';

const ahora = new Date('2026-12-05T12:00:00Z');
const haceMs = (ms: number) => new Date(ahora.getTime() - ms);
const DIA = 86_400_000;

describe('desplazamientoDeDemo', () => {
  it('sin datos de demo no mueve nada', () => {
    expect(desplazamientoDeDemo(null, ahora)).toBe(0);
  });

  it('con el último mensaje de hace 2 días, lo acerca hasta la edad de recién sembrado', () => {
    expect(desplazamientoDeDemo(haceMs(2 * DIA), ahora)).toBe(2 * DIA - FRESCURA_DEMO_MS);
  });

  it('si ya está más fresco o igual que recién sembrado, no mueve (es idempotente)', () => {
    expect(desplazamientoDeDemo(haceMs(FRESCURA_DEMO_MS), ahora)).toBe(0);
    expect(desplazamientoDeDemo(haceMs(60_000), ahora)).toBe(0);
  });

  it('unos segundos de retraso no cuentan: correrlo otra vez enseguida no mueve nada', () => {
    expect(desplazamientoDeDemo(haceMs(FRESCURA_DEMO_MS + 5_000), ahora)).toBe(0);
    expect(desplazamientoDeDemo(haceMs(FRESCURA_DEMO_MS + TOLERANCIA_DEMO_MS + 1), ahora)).toBe(TOLERANCIA_DEMO_MS + 1);
  });

  it('nunca mueve hacia atrás, aunque la hora esté en el futuro', () => {
    expect(desplazamientoDeDemo(new Date(ahora.getTime() + DIA), ahora)).toBe(0);
  });

  it('aplicarlo dos veces seguidas deja la segunda sin efecto', () => {
    const viejo = haceMs(5 * DIA);
    const d = desplazamientoDeDemo(viejo, ahora);
    expect(desplazamientoDeDemo(new Date(viejo.getTime() + d), ahora)).toBe(0);
  });
});
