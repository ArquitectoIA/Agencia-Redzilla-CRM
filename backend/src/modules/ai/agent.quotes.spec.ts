import { describe, expect, it } from 'vitest';
import { clientTurns, mergeQualification, realQuote, withoutCrmContext } from './agent.quotes.js';

/** U2: los bordes de la comparación de citas y de la limpieza del texto interno. */
const BLOQUE = '[Contexto del CRM]\nNombre conocido: Ana\n[Fin del contexto]\n\n';
const msg = (direction: string, body: string, type = 'TEXT') => ({ type, direction, body });

describe('Citas reales', () => {
  it('de una cita que trae el texto interno pegado queda solo lo que dijo el cliente', () => {
    expect(realQuote(`${BLOQUE}soy de Cali`, ['soy de Cali'])).toBe('soy de Cali');
  });

  it('una respuesta del asesor en medio separa los turnos; una nota no', () => {
    const conRespuesta = clientTurns([msg('INBOUND', 'Hola'), msg('OUTBOUND', 'x'), msg('INBOUND', 'soy de Cali')]);
    expect(realQuote('Hola soy de Cali', conRespuesta)).toBe('');
    const conNota = clientTurns([msg('INBOUND', 'Hola'), msg('OUTBOUND', 'nota', 'NOTE'), msg('INBOUND', 'soy de Cali')]);
    expect(realQuote('Hola soy de Cali', conNota)).toBe('Hola soy de Cali');
  });

  it('exige palabra completa por ambos lados y mira más allá de la primera aparición', () => {
    expect(realQuote('cali', ['recali'])).toBe('');
    expect(realQuote('Cali', ['Quiero calidad, vivo en Cali'])).toBe('Cali');
  });

  it.each([
    ['«soy de Cali».', 'soy de Cali.'],
    ['"soy de Cali"', 'soy de Cali'],
    ['Quiero el "combo 2"', 'Quiero el "combo 2"'],
  ])('no deja comillas a medias: %s', (cita, esperada) => {
    expect(realQuote(cita, ['soy de Cali. Quiero el "combo 2"'])).toBe(esperada);
  });

  it('un mensaje enorme de signos no frena el servidor', () => {
    const inicio = performance.now();
    expect(realQuote('soy de Cali', [`a${'!'.repeat(120_000)}a soy de Cali`])).toBe('soy de Cali');
    expect(performance.now() - inicio).toBeLessThan(2_000);
  });

  it('una cita buena nueva reemplaza a la anterior, y la respuesta también se limpia', () => {
    const previa = [{ key: 'ciudad', answer: 'Cali', quote: 'soy de Cali' }];
    expect(mergeQualification(previa, [{ key: 'ciudad', answer: 'cali', quote: 'vivo en Cali' }], ['vivo en Cali'])[0]!.quote).toBe('vivo en Cali');
    expect(mergeQualification([], [{ key: 'nombre', answer: `${BLOQUE}Ana`, quote: '' }], [])[0]!.answer).toBe('Ana');
  });
});

describe('Texto interno', () => {
  it('una mención suelta de la marca no se lleva lo que sigue', () => {
    expect(withoutCrmContext('Según el [Contexto del CRM] ya sabemos que eres de Cali. ¿Para cuándo?')).toBe('Según el ya sabemos que eres de Cali. ¿Para cuándo?');
    expect(withoutCrmContext('Listo [Fin del contexto] gracias')).toBe('Listo gracias');
  });
});

describe('Casos que no deben romperse', () => {
  it('los números cuentan como palabra', () => {
    expect(realQuote('tengo 200', ['tengo 2000'])).toBe('');
    expect(realQuote('200', ['son 200'])).toBe('200');
  });

  it('la puntuación de los bordes no descarta una cita buena', () => {
    expect(realQuote('soy de Cali.', ['soy de Cali, gracias'])).toBe('soy de Cali.');
  });

  it('una foto o un audio sin texto no rompen ni entran en los turnos', () => {
    const turnos = clientTurns([{ type: 'IMAGE', direction: 'INBOUND', body: null }, msg('INBOUND', 'Hola'), { type: 'AUDIO', direction: 'INBOUND', body: null }]);
    expect(turnos).toEqual(['Hola']);
  });

  it('una respuesta vacía no pisa la guardada; la misma respuesta con otra grafía conserva la cita', () => {
    const previa = [{ key: 'ciudad', answer: 'Medellín', quote: 'vivo en Medellín' }];
    expect(mergeQualification(previa, [{ key: 'ciudad', answer: '', quote: '' }], [])).toEqual(previa);
    expect(mergeQualification(previa, [{ key: 'ciudad', answer: 'medellin', quote: '' }], [])[0]!.quote).toBe('vivo en Medellín');
  });
});
