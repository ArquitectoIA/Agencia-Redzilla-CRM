import { describe, expect, it } from 'vitest';
import { vistaPreviaDelTipo } from './message-preview.js';

describe('vistaPreviaDelTipo', () => {
  it('nombra cada tipo sin texto', () => {
    expect(vistaPreviaDelTipo('IMAGE')).toBe('Imagen');
    expect(vistaPreviaDelTipo('IMAGE', { kind: 'sticker' })).toBe('Sticker');
    expect(vistaPreviaDelTipo('AUDIO')).toBe('Audio');
    expect(vistaPreviaDelTipo('VIDEO')).toBe('Video');
    expect(vistaPreviaDelTipo('DOCUMENT')).toBe('Documento');
    expect(vistaPreviaDelTipo('LOCATION')).toBe('Ubicación');
    expect(vistaPreviaDelTipo('UNSUPPORTED')).toBe('Mensaje no compatible');
  });
  it('un tipo desconocido no deja la fila vacía', () => {
    expect(vistaPreviaDelTipo('OTRO')).toBe('Mensaje');
  });
});
