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
