import type { MessageTemplate, TemplateMediaKind } from "../types";

/**
 * Borrador de una plantilla escrita en Redzy y sus reglas (las de Meta). El servidor aplica las mismas: aquí se avisa
 * antes de enviar, para no esperar la respuesta.
 */
export type BotonBorrador = { type: "QUICK_REPLY"; text: string } | { type: "URL"; text: string; url: string } | { type: "PHONE_NUMBER"; text: string; phone: string };

export type TipoEncabezado = "NONE" | "TEXT" | TemplateMediaKind;

export interface Borrador {
  name: string;
  language: string;
  category: "UTILITY" | "MARKETING";
  headerType: TipoEncabezado;
  headerText: string;
  headerExample: string;
  body: string;
  examples: string[];
  footer: string;
  buttons: BotonBorrador[];
  /** El archivo del encabezado queda fijo (se envía siempre); si no, se elige en cada envío. */
  fijo: boolean;
}

export const LIMITES = { encabezado: 60, cuerpo: 1024, pie: 60, boton: 25, enlace: 2000, botones: 10, enlaces: 2, llamadas: 1 } as const;

const MB = 1024 * 1024;
export const ARCHIVOS: Record<TemplateMediaKind, { tipos: string[]; maxBytes: number; nombre: string; ayuda: string }> = {
  IMAGE: { tipos: ["image/jpeg", "image/png"], maxBytes: 5 * MB, nombre: "Imagen", ayuda: "JPG o PNG, hasta 5 MB" },
  VIDEO: { tipos: ["video/mp4"], maxBytes: 16 * MB, nombre: "Video", ayuda: "MP4, hasta 16 MB" },
  DOCUMENT: { tipos: ["application/pdf"], maxBytes: 16 * MB, nombre: "Documento", ayuda: "PDF, hasta 16 MB" },
};

export const IDIOMAS: { code: string; label: string }[] = [
  { code: "es", label: "Español" },
  { code: "es_CO", label: "Español (Colombia)" },
  { code: "es_MX", label: "Español (México)" },
  { code: "es_AR", label: "Español (Argentina)" },
  { code: "es_ES", label: "Español (España)" },
  { code: "en", label: "Inglés" },
  { code: "en_US", label: "Inglés (EE. UU.)" },
  { code: "pt_BR", label: "Portugués (Brasil)" },
];

/** Motivos de rechazo de Meta, en palabras claras. */
export const MOTIVO_RECHAZO: Record<string, string> = {
  ABUSIVE_CONTENT: "Meta encontró contenido abusivo o no permitido.",
  CATEGORY_NOT_AVAILABLE: "La categoría elegida no está disponible para esta cuenta.",
  INCORRECT_CATEGORY: "La categoría no corresponde al contenido (por ejemplo, una promoción marcada como utilidad).",
  INVALID_FORMAT: "El formato no cumple las reglas de Meta: revisa los datos variables, sus ejemplos y la redacción.",
  PROMOTIONAL: "Meta la considera promocional: debe ir en la categoría Promoción.",
  SCAM: "Meta la considera engañosa o sospechosa.",
  TAG_CONTENT_MISMATCH: "El contenido no corresponde a lo que la plantilla dice ser.",
};

export const borradorVacio = (): Borrador => ({ name: "", language: "es", category: "UTILITY", headerType: "NONE", headerText: "", headerExample: "", body: "", examples: [], footer: "", buttons: [], fijo: false });

const HUECO = /\{\{\s*([^{}]*?)\s*\}\}/g;
const huecos = (texto: string) => [...texto.matchAll(HUECO)].map((m) => m[1]!);

/** El nombre en la forma que Meta acepta: minúsculas, sin tildes y lo demás como guion bajo. */
export function normalizarNombre(crudo: string) {
  return crudo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+/, "");
}

/** Cuántos datos distintos pide el cuerpo (0 si están mal numerados). */
export function datosDelCuerpo(cuerpo: string): { cuantos: number; error?: string } {
  const encontrados = huecos(cuerpo);
  if (encontrados.some((h) => !/^[1-9]\d*$/.test(h))) return { cuantos: 0, error: "Los datos del mensaje van numerados: {{1}}, {{2}}…" };
  const numeros = [...new Set(encontrados.map(Number))];
  if (numeros.some((n, i) => n !== i + 1)) return { cuantos: numeros.length, error: "Los datos del mensaje deben ir en orden y sin saltos: {{1}}, {{2}}, {{3}}…" };
  return { cuantos: numeros.length };
}

/** El siguiente dato que toca agregar al cuerpo. */
export const siguienteDato = (cuerpo: string) => `{{${datosDelCuerpo(cuerpo).cuantos + 1}}}`;

export function revisarArchivo(tipo: TemplateMediaKind, archivo: File): string | null {
  const regla = ARCHIVOS[tipo];
  // Sin tipo declarado (pasa en algunos teléfonos) decide el servidor, que mira el contenido real.
  if (archivo.type && !regla.tipos.includes(archivo.type)) return `${regla.nombre}: debe ser ${regla.ayuda.split(",")[0]}`;
  if (archivo.size > regla.maxBytes) return `El archivo pesa más de ${regla.maxBytes / MB} MB`;
  if (!archivo.size) return "El archivo está vacío";
  return null;
}

/** Todo lo que impide enviarla a revisión, en español. `tieneArchivo`: hay uno nuevo o uno ya guardado. */
/** Campo del formulario al que pertenece un error: el aviso sale junto a él. */
export type CampoBorrador = "wabaId" | "name" | "body" | `example:${number}` | "header" | "headerExample" | "file" | "footer" | "buttons" | `button:${number}`;
export interface ErrorDeCampo {
  campo: CampoBorrador;
  texto: string;
}

/** Lo que le falta al borrador, cada cosa con el campo donde se arregla. */
export function revisarCampos(b: Borrador, opciones: { nuevo: boolean; tieneArchivo: boolean }): ErrorDeCampo[] {
  const errores: ErrorDeCampo[] = [];
  const falta = (campo: CampoBorrador, texto: string) => errores.push({ campo, texto });
  if (opciones.nuevo) {
    const nombre = b.name.replace(/_+$/, "");
    if (!nombre) falta("name", "Escribe un nombre para la plantilla");
    else if (!/^[a-z0-9_]+$/.test(nombre)) falta("name", "El nombre solo admite minúsculas, números y guion bajo");
  }
  const cuerpo = b.body.trim();
  if (!cuerpo) falta("body", "Escribe el texto del mensaje");
  if (cuerpo.length > LIMITES.cuerpo) falta("body", `El texto admite hasta ${LIMITES.cuerpo} caracteres`);
  const datos = datosDelCuerpo(cuerpo);
  if (datos.error) falta("body", datos.error);
  else {
    if (/^\{\{\s*\d+\s*\}\}/.test(cuerpo) || /\{\{\s*\d+\s*\}\}$/.test(cuerpo)) falta("body", "El texto no puede empezar ni terminar con un dato: agrega alguna palabra antes y después");
    for (let i = 0; i < datos.cuantos; i++) if (!b.examples[i]?.trim()) falta(`example:${i}`, `Falta el ejemplo del dato {{${i + 1}}}`);
  }

  if (b.headerType === "TEXT") {
    const texto = b.headerText.trim();
    if (!texto) falta("header", "El encabezado está vacío");
    if (texto.length > LIMITES.encabezado) falta("header", `El encabezado admite hasta ${LIMITES.encabezado} caracteres`);
    const h = huecos(texto);
    if (h.length > 1 || (h.length === 1 && h[0] !== "1")) falta("header", "El encabezado admite un solo dato, escrito {{1}}");
    else if (h.length === 1 && !b.headerExample.trim()) falta("headerExample", "Falta el ejemplo del dato del encabezado");
  } else if (b.headerType !== "NONE" && !opciones.tieneArchivo) {
    falta("file", `Sube ${b.headerType === "IMAGE" ? "la imagen" : b.headerType === "VIDEO" ? "el video" : "el documento"} del encabezado`);
  }

  const pie = b.footer.trim();
  if (pie.length > LIMITES.pie) falta("footer", `El pie admite hasta ${LIMITES.pie} caracteres`);
  if (huecos(pie).length) falta("footer", "El pie no admite datos variables");

  if (b.buttons.length > LIMITES.botones) falta("buttons", `Se admiten hasta ${LIMITES.botones} botones`);
  if (b.buttons.filter((x) => x.type === "URL").length > LIMITES.enlaces) falta("buttons", `Se admiten hasta ${LIMITES.enlaces} botones de enlace`);
  if (b.buttons.filter((x) => x.type === "PHONE_NUMBER").length > LIMITES.llamadas) falta("buttons", "Se admite un solo botón de llamada");
  const rapidas = b.buttons.map((x) => x.type === "QUICK_REPLY");
  if (rapidas.filter((r, i) => i > 0 && r !== rapidas[i - 1]).length > 1) falta("buttons", "Las respuestas rápidas deben ir juntas, todas antes o todas después de los demás botones");
  b.buttons.forEach((boton, i) => {
    const n = i + 1;
    const texto = boton.text.trim();
    if (!texto) falta(`button:${i}`, `El botón ${n} no tiene texto`);
    if (texto.length > LIMITES.boton) falta(`button:${i}`, `El texto del botón ${n} admite hasta ${LIMITES.boton} caracteres`);
    if (boton.type === "URL") {
      const url = boton.url.trim();
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) falta(`button:${i}`, `El enlace del botón ${n} debe empezar por https:// y ser una dirección completa`);
      else if (url.includes("{{")) falta(`button:${i}`, `El enlace del botón ${n} debe ser fijo, sin datos variables`);
    }
    if (boton.type === "PHONE_NUMBER" && !/^\+?\d{7,15}$/.test(boton.phone.replace(/[\s()-]/g, ""))) falta(`button:${i}`, `El teléfono del botón ${n} va con indicativo de país y solo números, por ejemplo +573001234567`);
  });
  const textos = b.buttons.map((x) => x.text.trim().toLowerCase()).filter(Boolean);
  if (new Set(textos).size !== textos.length) falta("buttons", "Dos botones no pueden tener el mismo texto");
  return errores;
}

/** Solo los textos, en el orden del formulario. */
export function revisarBorrador(b: Borrador, opciones: { nuevo: boolean; tieneArchivo: boolean }): string[] {
  return revisarCampos(b, opciones).map((e) => e.texto);
}

/** Lo que se le envía al servidor. Nombre, idioma y cuenta solo viajan al crear. */
export function paraEnviar(b: Borrador) {
  const cuantos = datosDelCuerpo(b.body.trim()).cuantos;
  return {
    category: b.category,
    ...(b.headerType === "TEXT" ? { header: { type: "TEXT" as const, text: b.headerText.trim(), ...(b.headerExample.trim() ? { example: b.headerExample.trim() } : {}) } } : b.headerType !== "NONE" ? { header: { type: b.headerType } } : {}),
    body: b.body.trim(),
    examples: b.examples.slice(0, cuantos).map((e) => e.trim()),
    ...(b.footer.trim() ? { footer: b.footer.trim() } : {}),
    buttons: b.buttons.map((x) => ({ ...x, text: x.text.trim() })),
    ...(b.headerType !== "NONE" && b.headerType !== "TEXT" ? { keepFile: b.fijo } : {}),
  };
}

interface Parte {
  type?: string;
  format?: string;
  text?: string;
  example?: { header_text?: string[]; body_text?: string[][] };
  buttons?: { type?: string; text?: string; url?: string; phone_number?: string }[];
}

/** El formulario de una plantilla que ya existe, a partir de sus partes en Meta. */
export function desdePlantilla(t: MessageTemplate): Borrador {
  const partes = (Array.isArray(t.components) ? t.components : [{ type: "BODY", text: t.body }]) as Parte[];
  const parte = (tipo: string) => partes.find((p) => p.type?.toUpperCase() === tipo);
  const encabezado = parte("HEADER");
  const formato = encabezado?.format?.toUpperCase();
  const cuerpo = parte("BODY");
  return {
    name: t.name,
    language: t.language,
    category: t.category === "MARKETING" ? "MARKETING" : "UTILITY",
    headerType: formato === "TEXT" ? "TEXT" : formato === "IMAGE" || formato === "VIDEO" || formato === "DOCUMENT" ? formato : "NONE",
    headerText: formato === "TEXT" ? (encabezado?.text ?? "") : "",
    headerExample: encabezado?.example?.header_text?.[0] ?? "",
    body: cuerpo?.text ?? t.body,
    examples: cuerpo?.example?.body_text?.[0] ?? [],
    footer: parte("FOOTER")?.text ?? "",
    fijo: Boolean(t.media) && !t.structure.needsMedia,
    buttons: (parte("BUTTONS")?.buttons ?? []).flatMap((b): BotonBorrador[] => {
      const tipo = b.type?.toUpperCase();
      if (tipo === "QUICK_REPLY") return [{ type: "QUICK_REPLY", text: b.text ?? "" }];
      if (tipo === "URL") return [{ type: "URL", text: b.text ?? "", url: b.url ?? "" }];
      if (tipo === "PHONE_NUMBER") return [{ type: "PHONE_NUMBER", text: b.text ?? "", phone: b.phone_number ?? "" }];
      return [];
    }),
  };
}

/** El texto con los ejemplos puestos, para la vista previa. */
export function conEjemplos(texto: string, ejemplos: string[]) {
  return texto.replace(HUECO, (hueco, nombre: string) => ejemplos[Number(nombre) - 1]?.trim() || hueco);
}
