import { formatPhone } from '../identity/phone.js';

/**
 * Textos que ve la persona en el aviso: quién es el contacto y qué escribió (spec avisos-configurables, A13).
 * Todo es contenido de un tercero que se muestra en la pantalla bloqueada: se limpia y se recorta.
 */
export const MAX_PREVIEW = 100;
export const MAX_NAME = 40;

// Caracteres de control y de dirección del texto (invisibles, sirven para disfrazar un mensaje).
// oxlint-disable-next-line no-control-regex -- justamente se buscan caracteres de control
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]+/g;

/** Una sola línea, sin caracteres invisibles, recortada por caracteres (no corta un emoji por la mitad). */
export function cleanText(value: string | null | undefined, max: number): string {
  const flat = (value ?? '').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  // Por puntos de código a propósito: no corta un emoji simple por la mitad.
  // oxlint-disable-next-line typescript/no-misused-spread
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : flat;
}

export const NO_TEXT = 'Mensaje sin texto';

interface MessageLike {
  type: string;
  body?: string | null;
}

/** Lo que se muestra de un mensaje: su texto, o un emoji y una palabra si es una foto, un audio, etc. */
export function previewOf(message: MessageLike): string {
  const text = cleanText(message.body, MAX_PREVIEW);
  switch (message.type) {
    case 'IMAGE':
      return text ? `📷 ${text}` : '📷 Foto';
    case 'VIDEO':
      return text ? `🎥 ${text}` : '🎥 Video';
    case 'AUDIO':
      return '🎤 Audio';
    case 'DOCUMENT':
      return '📄 Documento';
    case 'LOCATION':
      return '📍 Ubicación';
    case 'STICKER':
      return '🖼️ Sticker';
    default:
      return text || NO_TEXT;
  }
}

interface ContactLike {
  name?: string | null;
  identifiers?: { type: string; value: string; retiredAt?: Date | null }[];
}

/** «María López · +57 300 123 4567»; sin nombre, el teléfono; sin teléfono, el correo; sin nada, «Contacto sin nombre». */
export function contactLabel(contact: ContactLike | null | undefined): string {
  const name = cleanText(contact?.name, MAX_NAME);
  const active = (contact?.identifiers ?? []).filter((i) => !i.retiredAt);
  const phone = active.find((i) => i.type === 'PHONE');
  const email = active.find((i) => i.type === 'EMAIL');
  const id = phone ? formatPhone(phone.value) : email ? cleanText(email.value, 60) : '';
  if (name && id) return `${name} · ${id}`;
  return name || id || 'Contacto sin nombre';
}
