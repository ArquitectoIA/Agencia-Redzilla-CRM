import { match } from './opt-out-keywords.js';

const recent = { receivedBroadcastWithin7Days: true };
const none = { receivedBroadcastWithin7Days: false };

describe('palabras de baja', () => {
  it('D11: «baja» y «stop» valen siempre, sin importar mayúsculas ni tildes', () => {
    for (const text of ['baja', 'Baja', 'BAJA', 'Bája', 'stop', 'STOP', 'Stop', '  baja  ', 'baja\n']) {
      expect(match(text, none), text).toBe(true);
      expect(match(text, recent), text).toBe(true);
    }
  });

  it('D41: «parar», «cancelar» y «no más» solo valen dentro de los 7 días tras una difusión', () => {
    for (const text of ['parar', 'Cancelar', 'CANCELAR', 'no más', 'No mas', 'NO  MÁS']) {
      expect(match(text, recent), text).toBe(true);
      expect(match(text, none), text).toBe(false);
    }
  });

  it('D12: una palabra de baja dentro de una frase más larga no cuenta', () => {
    for (const text of ['no me den de baja el pedido', 'baja el precio', 'quiero cancelar mi cita', 'stop ya', 'dar de baja', 'bajar', 'no más tarde de las 5', 'cancelar pedido']) {
      expect(match(text, recent), text).toBe(false);
    }
  });

  it('la puntuación de cierre y los signos de apertura no cambian la palabra', () => {
    for (const text of ['baja.', 'Baja!', '¡Baja!', 'stop.', 'STOP!!', 'baja,', '"baja"']) expect(match(text, none), text).toBe(true);
    expect(match('cancelar.', recent)).toBe(true);
    expect(match('¿cancelar?', recent)).toBe(true);
  });

  it('un mensaje vacío, solo signos o sin texto no es una baja', () => {
    for (const text of ['', '   ', '.', '!!', '👍']) expect(match(text, recent), JSON.stringify(text)).toBe(false);
    expect(match(null, recent)).toBe(false);
    expect(match(undefined, recent)).toBe(false);
  });

  it('otras palabras parecidas no cuentan', () => {
    for (const text of ['bajas', 'stopp', 'nomas', 'no', 'mas', 'alto', 'salir']) expect(match(text, recent), text).toBe(false);
  });

  it('un emoji o signo pegado a la palabra no impide la baja', () => {
    expect(match('baja 👍', none)).toBe(true);
    expect(match('stop 🙏', none)).toBe(true);
  });

  it('un mensaje muy largo no es una baja; el relleno de espacios no lo alarga', () => {
    expect(match(`baja${' '.repeat(100)}`, none)).toBe(true); // los espacios de relleno no cuentan para el largo
    expect(match(`STOP${'\n'.repeat(70)}`, none)).toBe(true);
    expect(match(`baja${'!'.repeat(100)}`, none)).toBe(false);
    expect(match(`${' '.repeat(100)}baja`, none)).toBe(true); // relleno delante
    expect(match(`${'\n'.repeat(70)}STOP${' '.repeat(70)}`, none)).toBe(true);
    // El tope son 64 caracteres sin contar el relleno: 64 entra, 65 no.
    expect(match(`baja${'!'.repeat(60)}`, none)).toBe(true);
    expect(match(`baja${'!'.repeat(61)}`, none)).toBe(false);
    expect(match(`baja${'!'.repeat(80)}`, none)).toBe(false);
    expect(match(`a${' '.repeat(200_000)}a`, recent)).toBe(false);
  });
});
