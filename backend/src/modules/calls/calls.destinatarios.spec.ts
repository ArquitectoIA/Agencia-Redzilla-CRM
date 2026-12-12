import { destinatarios } from './calls.destinatarios.js';

/** A quién le suena la llamada (plan llamadas-fase-1-entrantes, T009 y T010; criterios AC9, AC11, AC12, AC15). */
const m = (userId: string, rol: 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER', conectado: boolean) => ({ userId, rol, conectado });

describe('destinatarios de una llamada', () => {
  it('con persona asignada y conectada, el aviso es solo para ella', () => {
    const r = destinatarios({ asignadaId: 'asesor1', miembros: [m('asesor1', 'ADVISOR', true), m('asesor2', 'ADVISOR', true), m('gerente', 'MANAGER', true)] });
    expect(r).toEqual({ aviso: ['asesor1'], pushA: [] });
  });

  it('con la asignada desconectada, pasa a todo el equipo conectado', () => {
    const r = destinatarios({ asignadaId: 'asesor1', miembros: [m('asesor1', 'ADVISOR', false), m('asesor2', 'ADVISOR', true), m('gerente', 'MANAGER', true)] });
    expect(r.aviso).toEqual(['asesor2', 'gerente']);
    expect(r.pushA).toEqual([]);
  });

  it('sin persona asignada, el aviso es para todo el equipo conectado que puede escribir', () => {
    const r = destinatarios({ asignadaId: null, miembros: [m('a', 'ADVISOR', true), m('b', 'ADVISOR', false), m('c', 'ADMIN', true)] });
    expect(r.aviso).toEqual(['a', 'c']);
  });

  it('el observador nunca recibe el aviso, aunque esté conectado o sea la persona asignada', () => {
    expect(destinatarios({ asignadaId: null, miembros: [m('obs', 'VIEWER', true), m('a', 'ADVISOR', true)] }).aviso).toEqual(['a']);
    expect(destinatarios({ asignadaId: 'obs', miembros: [m('obs', 'VIEWER', true), m('a', 'ADVISOR', true)] }).aviso).toEqual(['a']);
  });

  it('con nadie conectado no hay aviso en pantalla y se avisa por notificación a la asignada y a la gerencia', () => {
    const r = destinatarios({
      asignadaId: 'asesor1',
      miembros: [m('asesor1', 'ADVISOR', false), m('asesor2', 'ADVISOR', false), m('gerente', 'MANAGER', false), m('dueño', 'OWNER', false), m('obs', 'VIEWER', false)],
    });
    expect(r.aviso).toEqual([]);
    expect(r.pushA).toEqual(['asesor1', 'gerente', 'dueño']);
  });

  it('sin persona asignada y nadie conectado, la notificación va solo a la gerencia', () => {
    const r = destinatarios({ asignadaId: null, miembros: [m('a', 'ADVISOR', false), m('g', 'ADMIN', false)] });
    expect(r).toEqual({ aviso: [], pushA: ['g'] });
  });

  it('un equipo vacío no rompe', () => {
    expect(destinatarios({ asignadaId: null, miembros: [] })).toEqual({ aviso: [], pushA: [] });
  });
});
