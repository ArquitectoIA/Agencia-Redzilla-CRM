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

/** Un país para los teléfonos de una carga que vienen sin código: su código y cuántos dígitos tiene un número nacional. */
export interface PhoneCountry {
  code: string;
  name: string;
  /** Largos posibles del número sin el código de país. */
  national: number[];
}

/** Países que se pueden elegir al importar. Colombia va primero porque es el país por defecto. */
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: '57', name: 'Colombia', national: [10] },
  { code: '52', name: 'México', national: [10] },
  { code: '1', name: 'Estados Unidos / Canadá', national: [10] },
  { code: '54', name: 'Argentina', national: [10, 11] },
  { code: '55', name: 'Brasil', national: [10, 11] },
  { code: '56', name: 'Chile', national: [9] },
  { code: '51', name: 'Perú', national: [9] },
  { code: '593', name: 'Ecuador', national: [9] },
  { code: '58', name: 'Venezuela', national: [10] },
  { code: '591', name: 'Bolivia', national: [8] },
  { code: '595', name: 'Paraguay', national: [9] },
  { code: '598', name: 'Uruguay', national: [8] },
  { code: '507', name: 'Panamá', national: [8] },
  { code: '506', name: 'Costa Rica', national: [8] },
  { code: '502', name: 'Guatemala', national: [8] },
  { code: '503', name: 'El Salvador', national: [8] },
  { code: '504', name: 'Honduras', national: [8] },
  { code: '505', name: 'Nicaragua', national: [8] },
  { code: '34', name: 'España', national: [9] },
];

/**
 * Un teléfono ya limpio (solo dígitos) a E.164 sin «+», sabiendo de qué país son los números que vienen sin código:
 *  - con «+» o «00» al inicio ya trae su código: se respeta tal cual (de cualquier país);
 *  - sin eso, si ya empieza por el código del país y el resto tiene un largo nacional, se deja;
 *  - si tiene un largo nacional, se le pone el código del país;
 *  - lo demás (largo 8 a 15) se deja como viene, porque puede ser de otro país con su código.
 * Colombia (57) conserva la regla de siempre: un móvil de 10 dígitos que empieza por 3 recibe el 57.
 */
function withCountry(digits: string, country: string, international: boolean): string | null {
  let d = digits;
  let intl = international;
  if (d.startsWith('00')) {
    d = d.slice(2);
    intl = true;
  }
  const inRange = (v: string) => (v.length >= 8 && v.length <= 15 ? v : null);
  if (intl) return inRange(d);
  if (country === '57') return normalizePhone(d);
  const meta = PHONE_COUNTRIES.find((c) => c.code === country);
  if (!meta) return inRange(d);
  if (d.startsWith(country) && meta.national.includes(d.length - country.length)) return d;
  if (meta.national.includes(d.length)) return country + d;
  return inRange(d);
}

export type ImportedPhone = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'ok'; phone: string };

/**
 * El teléfono de una celda de un archivo cargado (T16). Más estricto que `normalizePhone`, porque un archivo viene de Excel:
 *  - sin nada (o solo espacios, también duros) → `empty`;
 *  - `3001234567.0` (Excel lo guardó como decimal) → `3001234567`; `3.001234567E9` → el entero, solo si no pierde dígitos;
 *  - se quitan `+` del inicio, espacios, guiones, puntos y paréntesis; si queda algo que no es un dígito (letras, «ext 12»,
 *    un `+` en medio…) el valor es `invalid`: nunca se inventa un número juntando los dígitos sueltos;
 *  - lo que queda se completa según el país elegido para los números sin código (por defecto 57: un móvil de 10 dígitos que
 *    empieza por 3 lo recibe; un fijo de 10 dígitos que empieza por 6 NO lo recibe y queda tal cual). Un «+» o «00» al inicio
 *    quiere decir que ya trae su código de país y no se toca.
 */
export function classifyImportedPhone(raw: string | null | undefined, country = '57'): ImportedPhone {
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
  const phone = withCountry(digits, country, /^\(?\+/.test(text));
  return phone ? { kind: 'ok', phone } : { kind: 'invalid' };
}
