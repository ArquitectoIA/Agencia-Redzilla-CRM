import { describe, expect, it } from 'vitest';
import { CATEGORIAS, categoriaDe, describirAccion, prefijosDe } from './audit-describe.js';

describe('describirAccion', () => {
  it('dice qué etiqueta se puso, en una frase', () => {
    const d = describirAccion('person.tag.added', { tag: 'VIP' });
    expect(d.categoria).toBe('etiquetas');
    expect(d.texto).toBe('puso la etiqueta «VIP» a un contacto');
  });

  it('en un cambio de ficha dice qué campos tocó, nunca sus valores (datos personales)', () => {
    const d = describirAccion('person.updated', { name: 'Ana Pérez', city: 'Cali', summary: 'Quiere un plan', customFields: { cedula: '123' } });
    const todo = JSON.stringify(d);
    expect(todo).not.toContain('Ana Pérez');
    expect(todo).not.toContain('Cali');
    expect(todo).not.toContain('Quiere un plan');
    expect(todo).not.toContain('123');
    expect(d.texto).toContain('el nombre');
    expect(d.texto).toContain('la ciudad');
  });

  it('no muestra el correo de una invitación ni los ajustes completos de la cuenta', () => {
    const inv = describirAccion('member.invited', { email: 'ana@correo.com', role: 'ADVISOR' });
    expect(JSON.stringify(inv)).not.toContain('ana@correo.com');
    const aj = describirAccion('account.settings_updated', { timezone: 'America/Bogota', secretoRaro: 'zzz' });
    expect(JSON.stringify(aj)).not.toContain('zzz');
  });

  it('de un webhook muestra solo el dominio: la dirección puede traer una llave', () => {
    const d = describirAccion('webhook.created', { url: 'https://hooks.ejemplo.com/ruta?token=SECRETO', events: ['a'] });
    expect(JSON.stringify(d)).not.toContain('SECRETO');
    expect(JSON.stringify(d)).toContain('hooks.ejemplo.com');
  });

  it('de Redzy usa el título anotado, y sin él cae al tipo de acción', () => {
    expect(describirAccion('redzy.action.executed', { type: 'TAG_CONTACTS', changed: 3, title: 'Etiquetar con «Interesados»' }).texto).toContain('Etiquetar con «Interesados»');
    expect(describirAccion('redzy.action.executed', { type: 'MOVE_STAGE', changed: 3 }).texto).toContain('etapa');
  });

  it('una acción que no conoce se dice en genérico, sin volcar el diff', () => {
    const d = describirAccion('algo.nuevo', { dato: 'privado' });
    expect(d.categoria).toBe('otros');
    expect(JSON.stringify(d)).not.toContain('privado');
  });

  it('corta los textos largos y aguanta un diff vacío o raro', () => {
    expect(describirAccion('person.tag.added', { tag: 'x'.repeat(500) }).texto.length).toBeLessThan(160);
    expect(() => describirAccion('person.tag.added', null)).not.toThrow();
    expect(() => describirAccion('opportunity.moved', 'texto' as never)).not.toThrow();
  });
});

describe('categorías', () => {
  it('cada categoría trae prefijos y una acción cae en una sola', () => {
    expect(categoriaDe('person.tag.removed')).toBe('etiquetas');
    expect(categoriaDe('person.updated')).toBe('contactos');
    expect(categoriaDe('opportunity.moved')).toBe('embudo');
    expect(categoriaDe('account.plan_changed')).toBe('cobros');
    expect(categoriaDe('inventada')).toBe('otros');
    expect(prefijosDe('etiquetas')).toEqual(['person.tag.']);
    expect(prefijosDe('no-existe')).toBeNull();
    expect(CATEGORIAS.map((c) => c.id)).toContain('redzy');
  });
});
