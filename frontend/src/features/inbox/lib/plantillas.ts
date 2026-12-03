import type { MessageTemplate, TemplateSlot, TemplateStructure } from "../types";

export type TemplateValues = Record<string, string>;

const SLOT = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Rellena los huecos de una parte del mensaje; el que sigue vacío se deja a la vista. */
export function fillText(component: TemplateSlot["component"], text: string, values: TemplateValues) {
  return text.replace(SLOT, (hueco, name: string) => values[`${component}.${name}`]?.trim() || hueco);
}

/** El texto que quedará en el chat (el servidor arma el definitivo con las mismas reglas). */
export function templateText(t: TemplateStructure, values: TemplateValues) {
  return [t.header ? fillText("header", t.header, values) : undefined, fillText("body", t.body, values), t.footer].filter(Boolean).join("\n\n");
}

/** El primer dato del cuerpo suele ser el nombre: viene puesto y se puede cambiar. */
export function initialValues(t: TemplateStructure, firstName: string): TemplateValues {
  const first = t.slots.find((s) => s.component === "body");
  return first && firstName ? { [first.key]: firstName } : {};
}

export function isComplete(t: TemplateStructure, values: TemplateValues) {
  return t.slots.every((s) => values[s.key]?.trim());
}

export function slotLabel(slot: TemplateSlot) {
  return `${slot.component === "header" ? "Encabezado · dato" : "Dato"} {{${slot.name}}}`;
}

export const CATEGORY_LABEL: Record<MessageTemplate["category"], string> = {
  MARKETING: "Promoción",
  UTILITY: "Utilidad",
  AUTHENTICATION: "Autenticación",
};
