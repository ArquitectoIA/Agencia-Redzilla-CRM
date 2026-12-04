/**
 * Borrador de una plantilla de WhatsApp escrita en Redzy: sus reglas (las de Meta) y cómo se le entrega a Meta.
 * Sin base de datos ni red.
 */
export type MediaKind = 'IMAGE' | 'VIDEO' | 'DOCUMENT';

export type DraftHeader = { type: 'TEXT'; text: string; example?: string } | { type: MediaKind };

export type DraftButton = { type: 'QUICK_REPLY'; text: string } | { type: 'URL'; text: string; url: string } | { type: 'PHONE_NUMBER'; text: string; phone: string };

export interface TemplateDraft {
  category: 'UTILITY' | 'MARKETING';
  header?: DraftHeader;
  body: string;
  /** Un ejemplo por hueco del cuerpo, en orden: Meta los exige para revisar. */
  examples: string[];
  footer?: string;
  buttons: DraftButton[];
}

export const LIMITS = { name: 512, headerText: 60, body: 1024, footer: 60, buttonText: 25, url: 2000, buttons: 10, urlButtons: 2, phoneButtons: 1 } as const;

const MB = 1024 * 1024;
/** Tipos admitidos para el archivo del encabezado, con su tope. */
export const MEDIA_RULES: Record<MediaKind, { mimeTypes: string[]; maxBytes: number; label: string }> = {
  IMAGE: { mimeTypes: ['image/jpeg', 'image/png'], maxBytes: 5 * MB, label: 'La imagen debe ser JPG o PNG' },
  VIDEO: { mimeTypes: ['video/mp4'], maxBytes: 16 * MB, label: 'El video debe ser MP4' },
  DOCUMENT: { mimeTypes: ['application/pdf'], maxBytes: 16 * MB, label: 'El documento debe ser PDF' },
};

export const TEMPLATE_LANGUAGES = ['es', 'es_CO', 'es_MX', 'es_AR', 'es_ES', 'en', 'en_US', 'pt_BR'] as const;

const SLOT = /\{\{\s*([^{}]*?)\s*\}\}/g;
const isMedia = (h: DraftHeader | undefined): h is { type: MediaKind } => !!h && h.type !== 'TEXT';

/** El nombre en la forma que Meta acepta: minúsculas, sin tildes, y lo demás como guion bajo. */
export function normalizeTemplateName(raw: string) {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function validateTemplateName(name: string): string | null {
  if (!name) return 'Escribe un nombre para la plantilla';
  if (!/^[a-z0-9_]+$/.test(name)) return 'El nombre solo admite minúsculas, números y guion bajo';
  if (name.length > LIMITS.name) return `El nombre admite hasta ${LIMITS.name} caracteres`;
  return null;
}

/** Los huecos de un texto, tal como están escritos y en orden de aparición (con repetidos). */
function slotsOf(text: string) {
  return [...text.matchAll(SLOT)].map((m) => m[1]!);
}

/** Cuántos huecos distintos pide el cuerpo, o el motivo por el que están mal numerados. */
export function bodySlots(body: string): { count: number; error?: string } {
  const found = slotsOf(body);
  if (found.some((s) => !/^[1-9]\d*$/.test(s))) return { count: 0, error: 'Los datos del cuerpo van numerados: {{1}}, {{2}}…' };
  const numbers = [...new Set(found.map(Number))];
  // En orden de aparición: el primero que aparece es el 1, el siguiente nuevo es el 2…
  if (numbers.some((n, i) => n !== i + 1)) return { count: numbers.length, error: 'Los datos del cuerpo deben ir en orden y sin saltos: {{1}}, {{2}}, {{3}}…' };
  return { count: numbers.length };
}

/** Todo lo que Meta rechazaría, en español. Lista vacía: se puede enviar a revisión. */
export function validateDraft(draft: TemplateDraft): string[] {
  const errors: string[] = [];
  const body = draft.body.trim();

  if (!body) errors.push('Escribe el texto del mensaje');
  if (body.length > LIMITS.body) errors.push(`El texto admite hasta ${LIMITS.body} caracteres`);
  const slots = bodySlots(body);
  if (slots.error) errors.push(slots.error);
  else {
    if (/^\{\{\s*\d+\s*\}\}/.test(body) || /\{\{\s*\d+\s*\}\}$/.test(body)) errors.push('El texto no puede empezar ni terminar con un dato: agrega alguna palabra antes y después');
    for (let i = 0; i < slots.count; i++) if (!draft.examples[i]?.trim()) errors.push(`Falta el ejemplo del dato {{${i + 1}}}`);
  }

  const header = draft.header;
  if (header?.type === 'TEXT') {
    const text = header.text.trim();
    if (!text) errors.push('El encabezado está vacío');
    if (text.length > LIMITS.headerText) errors.push(`El encabezado admite hasta ${LIMITS.headerText} caracteres`);
    const found = slotsOf(text);
    if (found.length > 1 || (found.length === 1 && found[0] !== '1')) errors.push('El encabezado admite un solo dato, escrito {{1}}');
    else if (found.length === 1 && !header.example?.trim()) errors.push('Falta el ejemplo del dato del encabezado');
  }

  const footer = draft.footer?.trim();
  if (footer) {
    if (footer.length > LIMITS.footer) errors.push(`El pie admite hasta ${LIMITS.footer} caracteres`);
    if (slotsOf(footer).length) errors.push('El pie no admite datos variables');
  }

  const { buttons } = draft;
  if (buttons.length > LIMITS.buttons) errors.push(`Se admiten hasta ${LIMITS.buttons} botones`);
  if (buttons.filter((b) => b.type === 'URL').length > LIMITS.urlButtons) errors.push(`Se admiten hasta ${LIMITS.urlButtons} botones de enlace`);
  if (buttons.filter((b) => b.type === 'PHONE_NUMBER').length > LIMITS.phoneButtons) errors.push('Se admite un solo botón de llamada');
  // Meta quiere las respuestas rápidas juntas: todas al principio o todas al final.
  const quick = buttons.map((b) => b.type === 'QUICK_REPLY');
  const changes = quick.filter((q, i) => i > 0 && q !== quick[i - 1]).length;
  if (changes > 1) errors.push('Las respuestas rápidas deben ir juntas, todas antes o todas después de los demás botones');
  buttons.forEach((b, i) => {
    const n = i + 1;
    const text = b.text.trim();
    if (!text) errors.push(`El botón ${n} no tiene texto`);
    if (text.length > LIMITS.buttonText) errors.push(`El texto del botón ${n} admite hasta ${LIMITS.buttonText} caracteres`);
    if (slotsOf(text).length) errors.push(`El texto del botón ${n} no admite datos variables`);
    if (b.type === 'URL') {
      const url = b.url.trim();
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) errors.push(`El enlace del botón ${n} debe empezar por https:// y ser una dirección completa`);
      else if (url.length > LIMITS.url) errors.push(`El enlace del botón ${n} es demasiado largo`);
      else if (url.includes('{{')) errors.push(`El enlace del botón ${n} debe ser fijo, sin datos variables`);
    }
    if (b.type === 'PHONE_NUMBER' && !/^\+?\d{7,15}$/.test(b.phone.replace(/[\s()-]/g, ''))) errors.push(`El teléfono del botón ${n} va con indicativo de país y solo números, por ejemplo +573001234567`);
  });
  const texts = buttons.map((b) => b.text.trim().toLowerCase()).filter(Boolean);
  if (new Set(texts).size !== texts.length) errors.push('Dos botones no pueden tener el mismo texto');

  return errors;
}

/** `components` tal como Meta los recibe al crear o editar. `headerHandle`: la muestra ya subida del archivo. */
export function draftComponents(draft: TemplateDraft, headerHandle?: string): Record<string, unknown>[] {
  const components: Record<string, unknown>[] = [];
  const { header } = draft;
  if (header?.type === 'TEXT') {
    const text = header.text.trim();
    components.push({ type: 'HEADER', format: 'TEXT', text, ...(slotsOf(text).length ? { example: { header_text: [header.example!.trim()] } } : {}) });
  } else if (isMedia(header)) {
    components.push({ type: 'HEADER', format: header.type, example: { header_handle: [headerHandle ?? ''] } });
  }
  const body = draft.body.trim();
  const count = bodySlots(body).count;
  components.push({ type: 'BODY', text: body, ...(count ? { example: { body_text: [draft.examples.slice(0, count).map((e) => e.trim())] } } : {}) });
  if (draft.footer?.trim()) components.push({ type: 'FOOTER', text: draft.footer.trim() });
  if (draft.buttons.length) {
    components.push({
      type: 'BUTTONS',
      buttons: draft.buttons.map((b) =>
        b.type === 'URL'
          ? { type: 'URL', text: b.text.trim(), url: b.url.trim() }
          : b.type === 'PHONE_NUMBER'
            ? { type: 'PHONE_NUMBER', text: b.text.trim(), phone_number: `+${b.phone.replace(/\D/g, '')}` }
            : { type: 'QUICK_REPLY', text: b.text.trim() },
      ),
    });
  }
  return components;
}

/** El tipo de archivo que pide el encabezado de una plantilla (`null`: no lleva archivo). */
export function headerMediaKind(components: unknown): MediaKind | null {
  if (!Array.isArray(components)) return null;
  const header = (components as { type?: string; format?: string }[]).find((c) => c.type?.toUpperCase() === 'HEADER');
  const format = header?.format?.toUpperCase();
  return format === 'IMAGE' || format === 'VIDEO' || format === 'DOCUMENT' ? format : null;
}

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) => bytes.every((b, i) => data[offset + i] === b);

/** El tipo real del archivo según sus primeros bytes, no según su nombre ni lo que diga quien lo sube. */
export function sniffMimeType(data: Uint8Array): string | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (startsWith(data, [0x66, 0x74, 0x79, 0x70], 4)) return 'video/mp4';
  return null;
}

/** Comprueba el archivo del encabezado. Devuelve su tipo real o el motivo del rechazo. */
export function checkMediaFile(kind: MediaKind, data: Uint8Array): { ok: true; mimeType: string } | { ok: false; reason: string } {
  const rule = MEDIA_RULES[kind];
  if (!data.byteLength) return { ok: false, reason: 'El archivo está vacío' };
  if (data.byteLength > rule.maxBytes) return { ok: false, reason: `El archivo pesa más de ${rule.maxBytes / MB} MB` };
  const mimeType = sniffMimeType(data);
  if (!mimeType || !rule.mimeTypes.includes(mimeType)) return { ok: false, reason: `${rule.label}; el archivo que subiste no lo es` };
  return { ok: true, mimeType };
}

/** Archivo tal como llega de la pantalla. */
export interface UploadedMedia {
  data: Uint8Array;
  fileName: string;
}

/** Nombre de archivo presentable: sin rutas, sin caracteres de control ni invisibles (los que cambian el sentido del texto), y acotado. */
export function cleanFileName(raw: string, fallback: string) {
  // eslint-disable-next-line no-control-regex
  const name = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff"<>|:*?]/g, '').trim().slice(-120);
  return name || fallback;
}

/** El archivo del encabezado ya comprobado (tipo real, tamaño, nombre limpio), o el motivo por el que no sirve. */
export function acceptMediaFile(kind: MediaKind, upload: UploadedMedia): { ok: true; file: { kind: MediaKind; data: Uint8Array; mimeType: string; fileName: string } } | { ok: false; reason: string } {
  const check = checkMediaFile(kind, upload.data);
  if (!check.ok) return check;
  const fallback = kind === 'DOCUMENT' ? 'documento.pdf' : kind === 'VIDEO' ? 'video.mp4' : 'imagen';
  return { ok: true, file: { kind, data: upload.data, mimeType: check.mimeType, fileName: cleanFileName(upload.fileName, fallback) } };
}
