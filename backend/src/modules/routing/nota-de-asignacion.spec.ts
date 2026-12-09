import { describe, expect, it } from 'vitest';
import { textoDeAsignacion, type DatosDeAsignacion } from './nota-de-asignacion.js';

const nombres: Record<string, string> = { ana: 'Ana', beto: 'Beto', gina: 'Gina' };
const base: DatosDeAsignacion = { motivo: 'MANUAL', antes: null, despues: null, actor: 'gina', nombre: (id) => nombres[id] ?? 'Alguien' };
const con = (d: Partial<DatosDeAsignacion>) => textoDeAsignacion({ ...base, ...d });

describe('Nota del sistema al cambiar de asesor', () => {
  it('manual: de una persona a otra dice quién lo cambió, de quién y a quién', () => {
    expect(con({ antes: 'ana', despues: 'beto' })).toBe('🔁 Gina cambió el chat de Ana a Beto.');
  });
  it('manual: sin asesor antes dice a quién se asignó', () => {
    expect(con({ antes: null, despues: 'beto' })).toBe('👤 Gina asignó el chat a Beto.');
  });
  it('manual: quien actúa se lo queda él mismo', () => {
    expect(con({ antes: null, despues: 'gina' })).toBe('🙋 Gina se asignó el chat.');
    expect(con({ antes: 'ana', despues: 'gina' })).toBe('🙋 Gina tomó el chat que tenía Ana.');
  });
  it('manual: dejarlo sin asignar dice quién lo tenía', () => {
    expect(con({ antes: 'ana', despues: null })).toBe('↩️ Gina dejó el chat sin asignar (lo tenía Ana).');
  });
  it('no deja nota si no cambió nadie', () => {
    expect(con({ antes: 'ana', despues: 'ana' })).toBeNull();
    expect(con({ antes: null, despues: null })).toBeNull();
  });
  it('automático: solo avisa cuando pasa de una persona a otra, con su motivo', () => {
    expect(con({ motivo: 'SLA_BREACH', actor: null, antes: 'ana', despues: 'beto' })).toBe('⏱️ El chat pasó de Ana a Beto por demora en responder.');
    expect(con({ motivo: 'COVERAGE', actor: null, antes: 'ana', despues: 'beto' })).toBe('🔁 El chat pasó de Ana a Beto por cobertura.');
  });
  it('automático: el primer reparto de un chat nuevo no deja nota (no llenar cada chat)', () => {
    expect(con({ motivo: 'ROUND_ROBIN', actor: null, antes: null, despues: 'beto' })).toBeNull();
    expect(con({ motivo: 'HANDOFF', actor: null, antes: null, despues: 'beto' })).toBeNull();
  });
  it('sin actor conocido no inventa un nombre', () => {
    expect(con({ actor: null, antes: 'ana', despues: 'beto' })).toBe('🔁 Alguien del equipo cambió el chat de Ana a Beto.');
  });
});
