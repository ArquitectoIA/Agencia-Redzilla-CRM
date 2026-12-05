import type { MessageTemplate, TemplateSlot, TemplateStructure } from "../types";
import { IDIOMAS } from "./plantilla-borrador";

export type TemplateValues = Record<string, string>;

const SLOT = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Rellena los huecos de una parte del mensaje; el que sigue vacío se deja a la vista. */
export function fillText(component: TemplateSlot["component"], text: string, values: TemplateValues) {
  return text.replace(SLOT, (hueco, name: string) => values[`${component}.${name}`]?.trim() || hueco);
}

/** Un texto partido en trozos: los datos ya escritos van como texto; los que faltan, marcados con su nombre. */
export function partes(component: TemplateSlot["component"], text: string, values: TemplateValues) {
  const trozos: { texto: string; falta?: boolean }[] = [];
  let desde = 0;
  for (const hueco of text.matchAll(SLOT)) {
    if (hueco.index > desde) trozos.push({ texto: text.slice(desde, hueco.index) });
    const valor = values[`${component}.${hueco[1]}`]?.trim();
    trozos.push(valor ? { texto: valor } : { texto: slotLabel({ component, name: hueco[1] }), falta: true });
    desde = hueco.index + hueco[0].length;
  }
  if (desde < text.length) trozos.push({ texto: text.slice(desde) });
  return trozos;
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

/** Cómo se llama un dato en pantalla: «Dato 1», «Encabezado · dato 1». Sin llaves: no hace falta saber de Meta. */
export function slotLabel(slot: Pick<TemplateSlot, "component" | "name">) {
  return `${slot.component === "header" ? "Encabezado · dato" : "Dato"} ${slot.name}`;
}

/** Los datos que aún están vacíos, por su nombre en pantalla. */
export function faltantes(t: TemplateStructure, values: TemplateValues) {
  return t.slots.filter((s) => !values[s.key]?.trim()).map(slotLabel);
}

/** «A», «A y B», «A, B y C». */
export function enLista(cosas: string[]) {
  return new Intl.ListFormat("es", { type: "conjunction" }).format(cosas);
}

/** El nombre de Meta (`seguimiento_general`) en palabras normales: «Seguimiento general». */
export function nombreLegible(name: string) {
  const limpio = name.replace(/[_-]+/g, " ").trim();
  return limpio ? limpio[0].toUpperCase() + limpio.slice(1) : name;
}

/** El idioma por su nombre; si no está en la lista corta, se deja el código de Meta. */
export function nombreIdioma(code: string) {
  return IDIOMAS.find((i) => i.code === code)?.label ?? code;
}

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca en el nombre (el legible y el de Meta) y en el texto del mensaje; sin distinguir mayúsculas ni tildes. */
export function filtrarPlantillas<T extends Pick<MessageTemplate, "name" | "category" | "status" | "structure">>(lista: T[], filtro: { texto?: string; categoria?: MessageTemplate["category"]; estado?: MessageTemplate["status"] }) {
  const palabras = sinTildes(filtro.texto ?? "").split(/\s+/).filter(Boolean);
  return lista.filter((t) => {
    if (filtro.categoria && t.category !== filtro.categoria) return false;
    if (filtro.estado && t.status !== filtro.estado) return false;
    const donde = sinTildes([t.name, nombreLegible(t.name), t.structure.header, t.structure.body, t.structure.footer].filter(Boolean).join(" "));
    return palabras.every((p) => donde.includes(p));
  });
}

export const CATEGORY_LABEL: Record<MessageTemplate["category"], string> = {
  MARKETING: "Promoción",
  UTILITY: "Utilidad",
  AUTHENTICATION: "Autenticación",
};
