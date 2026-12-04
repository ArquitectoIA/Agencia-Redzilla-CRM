/**
 * Lectura de una plantilla de WhatsApp, sin base de datos ni red: qué muestra, qué huecos pide y cómo se envía.
 * Admite encabezado de texto o de archivo (imagen, video, documento), cuerpo, pie y botones fijos.
 */
import type { MediaKind } from './template-draft.js';

export interface TemplateSlot {
  /** `header.<nombre>` o `body.<nombre>`: con este nombre llegan los valores. */
  key: string;
  component: 'header' | 'body';
  name: string;
}

export interface TemplateStructure {
  header?: string;
  /** El encabezado es un archivo de este tipo. */
  headerMedia?: MediaKind;
  /** Lleva archivo y Redzy todavía no tiene la copia: hay que subirla para poder enviarla. */
  needsMedia?: boolean;
  body: string;
  footer?: string;
  buttons: string[];
  /** En orden de aparición; un hueco repetido figura una sola vez. */
  slots: TemplateSlot[];
  /** Motivo por el que aún no se puede enviar. */
  unsupported?: string;
}

interface Component {
  type?: string;
  format?: string;
  text?: string;
  buttons?: { type?: string; text?: string; url?: string }[];
}

type Values = Record<string, string | undefined>;

const SLOT = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const MEDIA_FORMATS = new Set(['IMAGE', 'VIDEO', 'DOCUMENT']);
const SENDABLE_BUTTONS = new Set(['QUICK_REPLY', 'PHONE_NUMBER', 'URL']);

function slotsIn(component: TemplateSlot['component'], text: string | undefined): TemplateSlot[] {
  const names = new Set([...(text ?? '').matchAll(SLOT)].map((m) => m[1]!));
  return [...names].map((name) => ({ key: `${component}.${name}`, component, name }));
}

export function parseTemplate(input: { category: string; components: unknown; body: string; parameterFormat: string; hasMedia?: boolean }): TemplateStructure {
  // Las plantillas locales (canales simulados) solo guardan el texto.
  const components = Array.isArray(input.components) ? (input.components as Component[]) : [{ type: 'BODY', text: input.body }];
  const result: TemplateStructure = { body: '', buttons: [], slots: [] };
  let unsupported = input.category === 'AUTHENTICATION' ? 'Las plantillas de autenticación aún no están disponibles' : undefined;

  for (const c of components) {
    switch (c.type?.toUpperCase()) {
      case 'HEADER':
        if (c.format?.toUpperCase() === 'TEXT') result.header = c.text;
        else if (MEDIA_FORMATS.has(c.format?.toUpperCase() ?? '')) result.headerMedia = c.format!.toUpperCase() as MediaKind;
        else unsupported ??= 'Encabezado con ubicación u otro formato';
        break;
      case 'BODY':
        result.body = c.text ?? '';
        break;
      case 'FOOTER':
        result.footer = c.text;
        break;
      case 'BUTTONS':
        for (const b of c.buttons ?? []) {
          result.buttons.push(b.text ?? '');
          if (!SENDABLE_BUTTONS.has(b.type?.toUpperCase() ?? '')) unsupported ??= 'Tiene un tipo de botón que aún no está disponible';
          else if (b.url?.includes('{{')) unsupported ??= 'Tiene un botón con enlace variable';
        }
        break;
      default:
        unsupported ??= 'Tiene un formato especial (carrusel, oferta u otro)';
    }
  }
  if (!result.body) unsupported ??= 'No tiene texto';
  if (result.headerMedia && !input.hasMedia) {
    result.needsMedia = true;
    unsupported ??= 'Falta subir el archivo del encabezado';
  }
  result.slots = [...slotsIn('header', result.header), ...slotsIn('body', result.body)];
  if (unsupported) result.unsupported = unsupported;
  return result;
}

export function missingSlots(template: TemplateStructure, values: Values): string[] {
  return template.slots.filter((s) => !values[s.key]?.trim()).map((s) => s.key);
}

/** El texto tal como lo recibe el cliente (sin los botones). */
export function renderTemplate(template: TemplateStructure, values: Values): string {
  const fill = (component: TemplateSlot['component'], text: string) => text.replace(SLOT, (_, name: string) => values[`${component}.${name}`]?.trim() ?? '');
  return [template.header ? fill('header', template.header) : undefined, fill('body', template.body), template.footer].filter(Boolean).join('\n\n');
}

/** Archivo ya entregado a WhatsApp, listo para ir en el encabezado. */
export interface HeaderMediaRef {
  kind: MediaKind | 'AUDIO';
  providerMediaId: string;
  fileName?: string;
}

/** `components` del envío a Meta. Los botones fijos no llevan componente. */
export function sendComponents(template: TemplateStructure, values: Values, parameterFormat: string, media?: HeaderMediaRef) {
  const named = parameterFormat === 'NAMED';
  const mediaHeader = media
    ? [{ type: 'header', parameters: [{ type: media.kind.toLowerCase(), [media.kind.toLowerCase()]: { id: media.providerMediaId, ...(media.kind === 'DOCUMENT' && media.fileName ? { filename: media.fileName } : {}) } }] }]
    : [];
  const components: unknown[] = (['header', 'body'] as const).flatMap((component) => {
    const slots = template.slots.filter((s) => s.component === component);
    if (!slots.length) return [];
    if (!named) slots.sort((a, b) => Number(a.name) - Number(b.name));
    const parameters = slots.map((s) => ({ type: 'text', ...(named ? { parameter_name: s.name } : {}), text: values[s.key]!.trim() }));
    return [{ type: component, parameters }];
  });
  components.unshift(...mediaHeader);
  return components.length ? components : undefined;
}
