import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_LENGTH, lessonFromAnswer, withoutPersonalData } from './questions.js';
import { MAX_LESSON_LENGTH } from './lessons.js';

describe('lessonFromAnswer', () => {
  it('une la pregunta y la respuesta en una sola regla', () => {
    expect(lessonFromAnswer('¿Tienen garantía?', 'Sí, 12 meses.')).toBe('Si preguntan «¿Tienen garantía?»: Sí, 12 meses.');
  });
  it('la respuesta más larga permitida con una pregunta larguísima sigue cabiendo en 300 caracteres', () => {
    const l = lessonFromAnswer('a'.repeat(500), 'b'.repeat(MAX_ANSWER_LENGTH));
    expect(l.length).toBeLessThanOrEqual(MAX_LESSON_LENGTH);
    expect(l.endsWith('b'.repeat(MAX_ANSWER_LENGTH))).toBe(true);
  });
  it('no deja teléfonos ni correos del cliente en la lección', () => {
    const l = lessonFromAnswer('Soy Ana, mi correo ana@correo.com y mi cel +57 300 123 4567: ¿envían a Cali?', 'Sí, a todo el país.');
    expect(l).not.toMatch(/ana@correo|300|4567/);
    expect(l).toContain('Sí, a todo el país.');
  });
  it('si de la pregunta no queda nada, la lección es solo la respuesta', () => {
    expect(lessonFromAnswer('3001234567', 'Atendemos de lunes a viernes.')).toBe('Atendemos de lunes a viernes.');
  });
});

describe('withoutPersonalData', () => {
  it('conserva números cortos como «2 años»', () => {
    expect(withoutPersonalData('garantía de 2 años')).toBe('garantía de 2 años');
  });
});
