import { describe, expect, it } from 'vitest';
import { assignedNotice, contactNotice, handoffNotice, messageNotice, slaNotice, callMissedNotice, trialNotice } from './notices.js';

const LABEL = 'María López · +57 300 123 4567';

describe('avisos que abren una conversación', () => {
  it('llamada sin atender: abre el chat y se agrupa por conversación', () => {
    expect(callMissedNotice('c1', LABEL)).toMatchObject({ title: 'Llamada sin atender', url: '/bandeja/c1', tag: 'call-c1', conversationId: 'c1', body: `${LABEL} llamó por WhatsApp y no había nadie conectado.` });
  });

  it('asignada: dice de quién se trata y abre esa conversación', () => {
    expect(assignedNotice('c1', LABEL)).toEqual({
      title: 'Nueva conversación asignada',
      body: `${LABEL} espera tu respuesta.`,
      url: '/bandeja/c1',
      tag: 'open-c1',
      conversationId: 'c1',
    });
  });

  it('contacto nuevo: el contacto y su primer mensaje', () => {
    expect(contactNotice('c1', LABEL, 'Hola, quiero información')).toMatchObject({
      title: 'Contacto nuevo',
      body: `${LABEL}: Hola, quiero información`,
      url: '/bandeja/c1',
    });
  });

  it('la IA te pasó una conversación: dice de quién se trata', () => {
    expect(handoffNotice('c1', LABEL)).toMatchObject({ title: 'Redzy te pasó una conversación', body: `${LABEL} necesita una persona.`, url: '/bandeja/c1' });
  });

  it('contacto nuevo, asignada y la IA te pasó comparten etiqueta (A11)', () => {
    const tags = new Set([assignedNotice('c1', LABEL).tag, contactNotice('c1', LABEL, 'x').tag, handoffNotice('c1', LABEL).tag]);
    expect([...tags]).toEqual(['open-c1']);
  });

  it('las etiquetas son de cada conversación', () => {
    expect(assignedNotice('c1', LABEL).tag).not.toBe(assignedNotice('c2', LABEL).tag);
  });
});

describe('respuesta vencida', () => {
  it('dice con quién era la conversación y no comparte etiqueta con los de apertura', () => {
    const notice = slaNotice('c1', LABEL);
    expect(notice).toMatchObject({ title: 'Respuesta vencida', url: '/bandeja/c1', tag: 'sla-c1' });
    expect(notice.body).toContain(LABEL);
    expect(notice.tag).not.toBe(assignedNotice('c1', LABEL).tag);
  });
});

describe('mensajes nuevos (A8)', () => {
  it('uno solo: el contacto de título, el mensaje de cuerpo y suena', () => {
    const notice = messageNotice('c1', LABEL, 1, ['Hola'], false);
    expect(notice).toMatchObject({ title: LABEL, body: 'Hola', url: '/bandeja/c1', tag: 'msg-c1', silent: false, conversationId: 'c1' });
  });

  it('varios sin leer: número en el título y últimas líneas en el cuerpo', () => {
    const notice = messageNotice('c1', LABEL, 3, ['Hola', '¿Hay cupo?', '📷 Foto'], true);
    expect(notice.title).toBe(`${LABEL} · 3 mensajes`);
    expect(notice.body).toBe('Hola\n¿Hay cupo?\n📷 Foto');
  });

  it('lleva el número de conversaciones sin leer solo si se conoce (también el cero, que limpia el icono)', () => {
    expect(messageNotice('c1', LABEL, 1, ['a'], false, 5).badge).toBe(5);
    expect(messageNotice('c1', LABEL, 1, ['a'], false, 0).badge).toBe(0);
    expect(messageNotice('c1', LABEL, 1, ['a'], false)).not.toHaveProperty('badge');
  });

  it('respeta si debe sonar o actualizarse en silencio', () => {
    expect(messageNotice('c1', LABEL, 2, ['a', 'b'], true).silent).toBe(true);
    expect(messageNotice('c1', LABEL, 2, ['a', 'b'], false).silent).toBe(false);
  });

  it('todos los mensajes de una conversación comparten etiqueta, y no la de apertura', () => {
    expect(messageNotice('c1', LABEL, 1, ['a'], false).tag).toBe(messageNotice('c1', LABEL, 2, ['a', 'b'], true).tag);
    expect(messageNotice('c1', LABEL, 1, ['a'], false).tag).not.toBe(assignedNotice('c1', LABEL).tag);
  });
});

describe('A2 · aviso de la prueba', () => {
  it('el día 4 y el día 5 llevan a Suscripción y no se mezclan entre sí', () => {
    const d4 = trialNotice(4);
    const d5 = trialNotice(5);
    expect(d4.url).toBe('/suscripcion');
    expect(d5.url).toBe('/suscripcion');
    expect(d4.title).toBe('Tu prueba termina en 2 días');
    expect(d5.title).toBe('Último día de tu prueba');
    expect(d4.body).toContain('2 días');
    expect(d5.body).toContain('último día');
    expect(d4.tag).not.toBe(d5.tag);
  });
});
