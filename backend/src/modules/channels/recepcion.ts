import { randomInt } from 'node:crypto';

/** Segundos que se espera el «hola» antes de dar la prueba por vencida. */
export const LIMITE_DE_PRUEBA_SEG = 180;

/** Meta fecha el mensaje al segundo y su reloj no es el nuestro: se perdonan unos segundos de diferencia hacia atrás. */
export const TOLERANCIA_DE_RELOJ_SEG = 5;

/** Lo que se guarda en los ajustes del canal mientras una prueba está en curso. */
export interface PruebaDeRecepcion {
  codigo: string;
  /** Cuándo se pulsó el botón: solo cuenta un mensaje posterior. */
  desde: string;
  /** Cuándo llegó el mensaje; null mientras se espera. */
  recibidaEn: string | null;
}

/**
 * `displayIdentifier` es texto libre («+57 300 123 4567», «(57) 300-123-4567», vacío…). Devuelve solo cifras con el
 * código de país, o null si no hay un número que sirva para un enlace de chat.
 */
export function numeroDeChat(crudo: string | null | undefined): string | null {
  if (!crudo) return null;
  let cifras = crudo.replace(/\D/g, '');
  if (cifras.startsWith('00')) cifras = cifras.slice(2);
  return cifras.length >= 8 && cifras.length <= 15 ? cifras : null;
}

/** Enlace que abre el chat de WhatsApp con ese número (en el celular, con un toque). */
export function enlaceDeChat(numero: string, texto?: string): string {
  return texto ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : `https://wa.me/${numero}`;
}

export const codigoDePrueba = (): string => String(randomInt(0, 10_000)).padStart(4, '0');

export const TEXTO_DE_PRUEBA = (codigo: string): string => `hola ${codigo}`;

/** Forma del «hola» de prueba: sirve para no consultar la base con cada mensaje que entra. */
export const PARECE_PRUEBA = /^\s*hola\s+\d{4}\s*$/i;

export function pruebaVigente(settings: unknown): PruebaDeRecepcion | null {
  const p = (settings as { pruebaRecepcion?: Partial<PruebaDeRecepcion> } | null)?.pruebaRecepcion;
  if (!p || typeof p.codigo !== 'string' || typeof p.desde !== 'string') return null;
  return { codigo: p.codigo, desde: p.desde, recibidaEn: typeof p.recibidaEn === 'string' ? p.recibidaEn : null };
}

/**
 * ¿Este mensaje es el «hola» de esta prueba? Debe traer el código, llegar después del botón y dentro del tiempo límite.
 * Una prueba ya confirmada también lo reconoce: así un reenvío del mismo aviso de Meta no se cuela como mensaje de un cliente.
 */
export function esMensajeDePrueba(body: string | undefined, llegoEn: string, prueba: PruebaDeRecepcion): boolean {
  if (!body || !PARECE_PRUEBA.test(body)) return false;
  if (body.match(/\d{4}/)?.[0] !== prueba.codigo) return false;
  const llego = Date.parse(llegoEn);
  const desde = Date.parse(prueba.desde);
  if (Number.isNaN(llego) || Number.isNaN(desde)) return false;
  return llego >= desde - TOLERANCIA_DE_RELOJ_SEG * 1000 && llego <= desde + LIMITE_DE_PRUEBA_SEG * 1000;
}
