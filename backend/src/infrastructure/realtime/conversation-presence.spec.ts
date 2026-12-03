import { describe, expect, it } from 'vitest';
import { ConversationPresence, PRESENCE_TTL_MS, TYPING_TTL_MS } from './conversation-presence.js';

/** Quién está viendo (y quién escribiendo) cada conversación. Vive en memoria: es una señal, no un dato que se guarde. */
describe('Presencia en conversaciones', () => {
  it('quien abre una conversación aparece viéndola, solo en esa cuenta', () => {
    const p = new ConversationPresence();
    p.focus('acc-1', 'c1', 'ana', false, 1000);
    expect(p.viewers('acc-1', 'c1', 1000)).toEqual([{ userId: 'ana', typing: false }]);
    expect(p.viewers('acc-2', 'c1', 1000)).toEqual([]);
    expect(p.viewers('acc-1', 'c2', 1000)).toEqual([]);
  });

  it('cambiar de conversación la saca de la anterior y avisa de las dos', () => {
    const p = new ConversationPresence();
    p.focus('acc-1', 'c1', 'ana', false, 1000);
    const afectadas = p.focus('acc-1', 'c2', 'ana', false, 2000);
    expect(afectadas.sort()).toEqual(['c1', 'c2']);
    expect(p.viewers('acc-1', 'c1', 2000)).toEqual([]);
    expect(p.viewers('acc-1', 'c2', 2000)).toEqual([{ userId: 'ana', typing: false }]);
  });

  it('escribir se ve mientras sea reciente y se apaga solo', () => {
    const p = new ConversationPresence();
    p.focus('acc-1', 'c1', 'ana', true, 1000);
    expect(p.viewers('acc-1', 'c1', 1000 + TYPING_TTL_MS - 1)).toEqual([{ userId: 'ana', typing: true }]);
    expect(p.viewers('acc-1', 'c1', 1000 + TYPING_TTL_MS + 1)).toEqual([{ userId: 'ana', typing: false }]);
  });

  it('una señal que no se renueva caduca (pestaña cerrada sin avisar)', () => {
    const p = new ConversationPresence();
    p.focus('acc-1', 'c1', 'ana', false, 1000);
    expect(p.viewers('acc-1', 'c1', 1000 + PRESENCE_TTL_MS + 1)).toEqual([]);
  });

  it('salir (o desconectarse) la quita y devuelve la conversación que dejó', () => {
    const p = new ConversationPresence();
    p.focus('acc-1', 'c1', 'ana', false, 1000);
    p.focus('acc-1', 'c1', 'beto', false, 1000);
    expect(p.leave('acc-1', 'ana')).toEqual(['c1']);
    expect(p.viewers('acc-1', 'c1', 1000)).toEqual([{ userId: 'beto', typing: false }]);
    expect(p.leave('acc-1', 'ana')).toEqual([]);
  });
});
