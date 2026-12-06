/**
 * Normaliza teléfonos a E.164 sin «+» (Ley de Postel: acepta +57, espacios, puntos…).
 * Un número colombiano de 10 dígitos que empieza por 3 recibe el prefijo 57.
 */
export function normalizePhone(raw: string | null | undefined, defaultCountry = '57'): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('3')) digits = defaultCountry + digits;
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

/** 573001234567 → «+57 300 123 4567» (chunking del PDF). */
export function formatPhone(e164: string): string {
  if (e164.startsWith('57') && e164.length === 12) {
    const n = e164.slice(2);
    return `+57 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  }
  return `+${e164}`;
}

export type ImportedPhone = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'ok'; phone: string };

/**
 * El teléfono de una celda de un archivo cargado (T16). Más estricto que `normalizePhone`, porque un archivo viene de Excel:
 *  - sin nada (o solo espacios, también duros) → `empty`;
 *  - `3001234567.0` (Excel lo guardó como decimal) → `3001234567`; `3.001234567E9` → el entero, solo si no pierde dígitos;
 *  - se quitan `+` del inicio, espacios, guiones, puntos y paréntesis; si queda algo que no es un dígito (letras, «ext 12»,
 *    un `+` en medio…) el valor es `invalid`: nunca se inventa un número juntando los dígitos sueltos;
 *  - lo que queda pasa por `normalizePhone` (país por defecto 57: un móvil de 10 dígitos que empieza por 3 lo recibe; un
 *    fijo de 10 dígitos que empieza por 6 NO lo recibe y queda tal cual).
 */
export function classifyImportedPhone(raw: string | null | undefined): ImportedPhone {
  const text = (raw ?? '').replace(/[\s​﻿]/g, '');
  if (!text) return { kind: 'empty' };
  let value = text;
  const decimal = /^(\+?\d+)\.0+$/.exec(value);
  const scientific = /^\+?(\d+)(?:\.(\d+))?[eE]\+?(\d{1,3})$/.exec(value);
  if (decimal) value = decimal[1];
  else if (/^\+?\d+\.\d+$/.test(value)) return { kind: 'invalid' }; // un decimal de verdad (3001234567.5), no un número con puntos
  else if (scientific) {
    const [, int, frac = '', exp] = scientific;
    const shift = Number(exp) - frac.length;
    // Solo si la mantisa trae TODOS los dígitos. Con menos, Excel ya redondeó: rellenar con ceros inventaría el teléfono de otra persona.
    if (shift !== 0) return { kind: 'invalid' };
    value = int + frac;
  }
  const digits = value.replace(/[-.()]/g, '').replace(/^\+/, ''); // primero los separadores: «(+57) 300…» lleva el + tras el paréntesis
  if (!/^\d+$/.test(digits)) return { kind: 'invalid' };
  const phone = normalizePhone(digits);
  return phone ? { kind: 'ok', phone } : { kind: 'invalid' };
}
