import { NOMBRE_MAXIMO, mismoNombre, nombreLibre } from './nombres.js';

describe('nombreLibre', () => {
  it('deja el nombre igual si nadie lo usa', () => {
    expect(nombreLibre('Bienvenida', ['Otra'])).toBe('Bienvenida');
  });
  it('agrega (2) al repetir y sigue contando', () => {
    expect(nombreLibre('Bienvenida', ['Bienvenida'])).toBe('Bienvenida (2)');
    expect(nombreLibre('Bienvenida', ['Bienvenida', 'Bienvenida (2)'])).toBe('Bienvenida (3)');
  });
  it('ignora mayúsculas y espacios de los bordes', () => {
    expect(nombreLibre('  bienvenida ', ['BIENVENIDA'])).toBe('bienvenida (2)');
  });
  it('rellena el hueco libre más bajo', () => {
    expect(nombreLibre('A1', ['A1', 'A1 (3)'])).toBe('A1 (2)');
  });
  it('nunca pasa de 80 caracteres', () => {
    const largo = 'x'.repeat(NOMBRE_MAXIMO);
    const r = nombreLibre(largo, [largo, `${'x'.repeat(NOMBRE_MAXIMO - 4)} (2)`]);
    expect(r.length).toBeLessThanOrEqual(NOMBRE_MAXIMO);
    expect(r.endsWith(' (3)')).toBe(true);
  });
});

describe('mismoNombre', () => {
  it('compara sin mayúsculas ni espacios de borde', () => {
    expect(mismoNombre(' Hola ', 'hola')).toBe(true);
    expect(mismoNombre('Hola', 'Hola 2')).toBe(false);
  });
});
