/** Preguntas sin respuesta (D4): reglas puras, sin base de datos. */
import { MAX_LESSON_LENGTH } from './lessons.js';

/** Largo máximo de la pregunta del cliente que se guarda. */
export const MAX_QUESTION_LENGTH = 500;
/** Largo máximo de la respuesta que escribe la persona: con la pregunta resumida cabe en una lección. */
export const MAX_ANSWER_LENGTH = 180;
/** Cuánto de la pregunta entra en la lección. */
const QUESTION_IN_LESSON = 90;

/** Quita correos y números largos (teléfonos, documentos): la lección no lleva datos del cliente. */
export function withoutPersonalData(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '')
    .replace(/\+?\d[\d\s().-]{4,}\d/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** La lección que sale de responder una pregunta: «Si preguntan «…»: respuesta». Nunca pasa del largo de una lección. */
export function lessonFromAnswer(question: string, answer: string): string {
  const q = withoutPersonalData(question);
  const short = q.length > QUESTION_IN_LESSON ? `${q.slice(0, QUESTION_IN_LESSON - 1).trimEnd()}…` : q;
  const text = short ? `Si preguntan «${short}»: ${answer}` : answer;
  return text.slice(0, MAX_LESSON_LENGTH);
}
