import type { Prisma } from '../../generated/prisma/client.js';

/** Con menos letras no se buscan mensajes: recorrerlos todos sería lento y devolvería casi todo. */
export const MIN_BUSQUEDA_EN_MENSAJES = 2;
/** Dígitos mínimos para tratar lo escrito como un teléfono. */
const MIN_DIGITOS_TELEFONO = 3;

/**
 * Condiciones de la búsqueda de la bandeja: nombre de la persona, su usuario de WhatsApp (con o sin «@»), teléfono, nombre o
 * número de la cuenta del canal («WhatsApp Ventas», «0001») y cualquier mensaje de la cuenta, nunca las notas internas. Se combinan con el alcance
 * de la cuenta y del asesor que ya aplica el servicio.
 */
export function condicionesDeBusqueda(term: string, accountId: string): Prisma.ConversationWhereInput {
  const or: Prisma.ConversationWhereInput[] = [
    { person: { name: { contains: term, mode: 'insensitive' } } },
    { channel: { OR: [{ name: { contains: term, mode: 'insensitive' } }, { displayIdentifier: { contains: term, mode: 'insensitive' } }] } },
  ];
  // Solo se trata como teléfono si lo escrito parece uno (dígitos, espacios, guiones, paréntesis y +). Así «5 sedes»
  // no trae todas las personas con un 5 en el número.
  if (/^[\d\s()+-]+$/.test(term)) {
    const digits = term.replace(/\D/g, '');
    if (digits.length >= MIN_DIGITOS_TELEFONO) or.push({ person: { identifiers: { some: { value: { contains: digits } } } } });
  }
  // El usuario de WhatsApp (a-z, 0-9, «.» y «_», con al menos una letra) se busca con o sin la «@». Un número suelto no lo es.
  const usuario = term.replace(/^@/, '');
  if (usuario.length >= MIN_BUSQUEDA_EN_MENSAJES && /^[a-z0-9._]+$/i.test(usuario) && /[a-z]/i.test(usuario)) {
    or.push({ person: { identifiers: { some: { type: 'WA_USERNAME', retiredAt: null, value: { contains: usuario, mode: 'insensitive' } } } } });
  }
  if (term.length >= MIN_BUSQUEDA_EN_MENSAJES) {
    or.push({ messages: { some: { accountId, type: { not: 'NOTE' }, body: { contains: term, mode: 'insensitive' } } } });
  }
  return { OR: or };
}

const ANTES = 30;
const DESPUES = 60;

/** Trozo del mensaje alrededor de lo encontrado, en una sola línea, con «…» donde se recortó. */
export function fragmentoAlrededor(body: string, term: string): string {
  const texto = body.replace(/\s+/g, ' ').trim();
  const i = texto.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return texto.length > ANTES + DESPUES ? `${texto.slice(0, ANTES + DESPUES)}…` : texto;
  const inicio = Math.max(0, i - ANTES);
  const fin = Math.min(texto.length, i + term.length + DESPUES);
  return `${inicio > 0 ? '…' : ''}${texto.slice(inicio, fin)}${fin < texto.length ? '…' : ''}`;
}
