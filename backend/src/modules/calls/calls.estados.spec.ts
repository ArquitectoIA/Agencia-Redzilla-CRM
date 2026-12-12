import { desenlaceDeTerminate, ESTADOS_FINALES, esFinal, estadosPrevios, puedePasar } from './calls.estados.js';

/** Estados de una llamada (plan llamadas-fase-1-entrantes, T005). */
describe('estados de la llamada', () => {
  it('el camino feliz: suena → la toman → audio conectado → termina', () => {
    expect(puedePasar('RINGING', 'ANSWERING')).toBe(true);
    expect(puedePasar('ANSWERING', 'ACCEPTED')).toBe(true);
    expect(puedePasar('ACCEPTED', 'ENDED')).toBe(true);
  });

  it('rechazar y no atender solo se puede mientras suena', () => {
    expect(puedePasar('RINGING', 'REJECTED')).toBe(true);
    expect(puedePasar('RINGING', 'MISSED')).toBe(true);
    expect(puedePasar('ACCEPTED', 'REJECTED')).toBe(false);
    expect(puedePasar('ANSWERING', 'REJECTED')).toBe(false);
  });

  it('una llamada tomada puede cortarse antes de conectar el audio', () => {
    expect(puedePasar('ANSWERING', 'MISSED')).toBe(true);
    expect(puedePasar('ANSWERING', 'ENDED')).toBe(true);
  });

  it('un estado final no cambia nunca, y no se vuelve atrás', () => {
    for (const final of ESTADOS_FINALES) {
      expect(esFinal(final)).toBe(true);
      for (const a of ['RINGING', 'ANSWERING', 'ACCEPTED', 'ENDED', 'REJECTED', 'MISSED'] as const) expect(puedePasar(final, a)).toBe(false);
    }
    expect(puedePasar('ACCEPTED', 'ANSWERING')).toBe(false);
    expect(puedePasar('ANSWERING', 'RINGING')).toBe(false);
    expect(esFinal('RINGING')).toBe(false);
  });
});

describe('cómo termina según el aviso terminate de Meta', () => {
  it('con duración fue una llamada contestada', () => {
    expect(desenlaceDeTerminate({ estadoActual: 'ACCEPTED', durationSec: 42, status: 'COMPLETED' })).toEqual({ estado: 'ENDED', duracionSeg: 42 });
  });

  it('sin duración y sin que nadie la hubiera conectado fue no atendida', () => {
    expect(desenlaceDeTerminate({ estadoActual: 'RINGING', status: 'COMPLETED' })).toEqual({ estado: 'MISSED' });
    expect(desenlaceDeTerminate({ estadoActual: 'ANSWERING', status: 'COMPLETED' })).toEqual({ estado: 'MISSED' });
  });

  it('una llamada que ya estaba conectada y termina sin duración cuenta desde que se conectó', () => {
    const conectadaHace = new Date('2026-12-12T10:00:00Z');
    expect(desenlaceDeTerminate({ estadoActual: 'ACCEPTED', status: 'COMPLETED', conectadaEn: conectadaHace, ahora: new Date('2026-12-12T10:01:05Z') })).toEqual({ estado: 'ENDED', duracionSeg: 65 });
  });

  it('un fallo de Meta antes de contestar es no atendida y deja el motivo', () => {
    expect(desenlaceDeTerminate({ estadoActual: 'RINGING', status: 'FAILED', errorMessage: 'Media negotiation failed' })).toEqual({ estado: 'MISSED', motivo: 'Media negotiation failed' });
  });
});

/** Desde qué estados se puede llegar a otro: es la guarda que evita pisar un desenlace que llegó en medio. */
describe('estadosPrevios', () => {
  it('a «no atendida» solo se llega sonando o tomada', () => {
    expect([...estadosPrevios('MISSED')].sort()).toEqual(['ANSWERING', 'RINGING']);
  });
  it('a «terminada» solo se llega desde tomada o conectada, nunca sonando', () => {
    expect([...estadosPrevios('ENDED')].sort()).toEqual(['ACCEPTED', 'ANSWERING']);
  });
  it('a «rechazada» solo se llega sonando', () => {
    expect([...estadosPrevios('REJECTED')]).toEqual(['RINGING']);
  });
  it('un estado final nunca es punto de partida', () => {
    for (const hacia of ['ENDED', 'MISSED', 'REJECTED', 'ACCEPTED', 'ANSWERING'] as const) {
      for (const final of ESTADOS_FINALES) expect(estadosPrevios(hacia)).not.toContain(final);
    }
  });
});
