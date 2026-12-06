import type { Channel } from "@/features/settings/api/settings.service";
import type { MessageTemplate, TemplateSlot } from "@/features/inbox/types";
import { slotLabel } from "@/features/inbox/lib/plantillas";
import type { AudienciaDeDifusion, ConfirmacionDeArchivo, DefinicionDeDifusion, FiltrosDeAudiencia, LecturaDeArchivo, OrigenDeHueco } from "../types";

/**
 * Lo que la persona va poniendo en el asistente. Vive solo en la pantalla: nada se guarda (ni en el servidor ni en el
 * navegador) hasta que se envía o se programa.
 */
export type TipoDeOrigen = "" | "FIELD:firstName" | "FIELD:name" | "TEXT" | "COLUMN";

export interface OrigenEditable {
  tipo: TipoDeOrigen;
  reserva: string;
  texto: string;
  /** Título exacto de la columna del archivo confirmado (solo con `COLUMN`; el texto de respaldo va en `reserva`). */
  columna: string;
}

/** Un archivo leído, a la espera de que se elijan las columnas y se confirme. */
export interface ArchivoLeido extends LecturaDeArchivo {
  /** Lo que está elegido ahora (vacío = sin elegir). */
  telefono: string;
  nombre: string;
}

/** Un archivo confirmado: sus contactos ya existen y entran en la audiencia. */
export interface ArchivoConfirmado extends Pick<ConfirmacionDeArchivo, "importId" | "accepted" | "rejectedCount" | "rejected" | "truncated" | "phoneColumn" | "nameColumn"> {
  fileName: string;
  columns: string[];
}

export interface Borrador {
  name: string;
  channelId: string;
  /** `nombre|idioma` de la plantilla elegida. */
  plantilla: string;
  origenes: Record<string, OrigenEditable>;
  archivoId: string | null;
  /** El archivo de contactos: leído (por confirmar) y, después, confirmado. Solo uno a la vez. */
  lectura: ArchivoLeido | null;
  archivo: ArchivoConfirmado | null;
  modo: "FILTROS" | "TODOS";
  tagIds: string[];
  stageIds: string[];
  ownerIds: string[];
  channelIds: string[];
  /** `AAAA-MM-DD`, día de Colombia. */
  antes: string;
  despues: string;
}

export const BORRADOR_VACIO: Borrador = { name: "", channelId: "", plantilla: "", origenes: {}, archivoId: null, lectura: null, archivo: null, modo: "FILTROS", tagIds: [], stageIds: [], ownerIds: [], channelIds: [], antes: "", despues: "" };

export const claveDePlantilla = (t: Pick<MessageTemplate, "name" | "language">) => `${t.name}|${t.language}`;

/** ¿Hay algo escrito o elegido que se perdería al salir? */
export const hayDatos = (b: Borrador) => b.name.trim() !== "" || b.channelId !== "" || b.plantilla !== "";

/** Tope de cada hueco en WhatsApp (los mismos del servidor): cabecera 60, cuerpo 1024; la reserva, 200; el texto fijo, 1000. */
const TOPE_HUECO = { header: 60, body: 1024 } as const;
const TOPE_RESERVA = 200;
const TOPE_TEXTO = 1000;

/** Meta no admite saltos de línea ni espacios repetidos dentro de un hueco: el servidor los junta igual. */
export const limpiar = (texto: string) => texto.replace(/\s+/g, " ").trim();

/** Los números de WhatsApp a los que se puede enviar: conectados y de WhatsApp. */
export const canalesDeEnvio = (canales: Channel[] | undefined) => (canales ?? []).filter((c) => c.type === "WHATSAPP" && c.status === "CONNECTED");

/**
 * Las plantillas que se ofrecen para un número: aprobadas, que Redzy sabe enviar, y de la cuenta de WhatsApp de ese
 * número (lo mismo que decide el servidor: números simulados, las de ejemplo; reales, las de su cuenta de Meta).
 */
export function plantillasDelCanal(plantillas: MessageTemplate[] | undefined, canal: Channel | undefined): MessageTemplate[] {
  if (!canal || !plantillas) return [];
  const simulado = Boolean(canal.settings?.simulated);
  return plantillas.filter((t) => t.status === "APPROVED" && !t.structure.unsupported && (simulado ? t.wabaId === "" : Boolean(canal.wabaId) && t.wabaId === canal.wabaId));
}

/**
 * El archivo que cuenta ahora: solo con filtros. «Todos los contactos» va solo, así que con él el archivo (que sigue
 * guardado) ni entra en la audiencia ni ofrece sus columnas.
 */
export const archivoVigente = (b: Borrador): ArchivoConfirmado | null => (b.modo === "FILTROS" ? b.archivo : null);

/** Los títulos de las columnas que se pueden usar como dato; `null` si no hay archivo confirmado. */
export const columnasDelArchivo = (b: Borrador): string[] | null => archivoVigente(b)?.columns ?? null;

/** Quita lo que ya no se puede cumplir: sin archivo, los huecos de columna vuelven a pedirse; con otro archivo, solo la columna que ya no existe. */
export function reconciliarOrigenes(origenes: Record<string, OrigenEditable>, columnas: string[] | null): Record<string, OrigenEditable> {
  const nuevos: Record<string, OrigenEditable> = {};
  for (const [clave, e] of Object.entries(origenes)) {
    if (e.tipo !== "COLUMN") nuevos[clave] = e;
    else if (!columnas) nuevos[clave] = { tipo: "", reserva: "", texto: "", columna: "" };
    else nuevos[clave] = columnas.includes(e.columna) ? e : { ...e, columna: "" };
  }
  return nuevos;
}

/** El origen de un hueco ya listo para mandar; `null` si le falta algo. `columnas`: las del archivo confirmado, si lo hay. */
export function origenListo(slot: TemplateSlot, e: OrigenEditable | undefined, columnas: string[] | null = null): OrigenDeHueco | null {
  if (!e || !e.tipo) return null;
  const tope = TOPE_HUECO[slot.component];
  if (e.tipo === "COLUMN") {
    const fallback = limpiar(e.reserva);
    if (!columnas || !columnas.includes(e.columna) || !fallback || fallback.length > Math.min(TOPE_RESERVA, tope)) return null;
    return { kind: "COLUMN", column: e.columna, fallback };
  }
  if (e.tipo === "TEXT") {
    const text = limpiar(e.texto);
    return text && text.length <= Math.min(TOPE_TEXTO, tope) ? { kind: "TEXT", text } : null;
  }
  const fallback = limpiar(e.reserva);
  return fallback && fallback.length <= Math.min(TOPE_RESERVA, tope) ? { kind: "FIELD", field: e.tipo === "FIELD:name" ? "name" : "firstName", fallback } : null;
}

/** Qué falta en el paso 2, con el nombre que ve la persona. */
export function faltasDeDatos(t: MessageTemplate, b: Borrador): string[] {
  const columnas = columnasDelArchivo(b);
  const faltas = t.structure.slots.filter((s) => !origenListo(s, b.origenes[s.key], columnas)).map(slotLabel);
  if (t.structure.headerMedia && t.structure.needsMedia && !b.archivoId) faltas.push(`${t.structure.headerMedia === "IMAGE" ? "la" : "el"} ${NOMBRE_ARCHIVO[t.structure.headerMedia]}`);
  return faltas;
}

export const NOMBRE_ARCHIVO = { IMAGE: "imagen", VIDEO: "video", DOCUMENT: "documento" } as const;

const DIA_COLOMBIA = /^\d{4}-\d{2}-\d{2}$/;

/** Años que se aceptan en un filtro de fecha (cualquier otro es casi seguro un error al teclear, como 20266). */
export const ANIO_MINIMO = 2000;
export const ANIO_MAXIMO = 2100;
export const DIA_MINIMO = `${ANIO_MINIMO}-01-01`;
export const DIA_MAXIMO = `${ANIO_MAXIMO}-12-31`;

/** ¿Es un día real, `AAAA-MM-DD`, dentro de los años que se aceptan? */
export function diaValido(dia: string): boolean {
  if (!DIA_COLOMBIA.test(dia)) return false;
  const [a, m, d] = dia.split("-").map(Number);
  if (a < ANIO_MINIMO || a > ANIO_MAXIMO) return false;
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Lo que se le dice a quien escribió una fecha que no sirve en un filtro; `null` si está vacía o es buena. */
export const errorDeFecha = (dia: string): string | null => (dia === "" || diaValido(dia) ? null : "Revisa esta fecha");

/** ¿Alguna de las dos fechas del filtro está escrita pero no sirve? Entonces el paso no avanza: nunca se descarta en silencio. */
export const hayFechaInvalida = (b: Borrador) => b.modo === "FILTROS" && (errorDeFecha(b.antes) !== null || errorDeFecha(b.despues) !== null);

/** El comienzo de un día de Colombia (UTC-5, sin horario de verano), como instante con zona. */
export function inicioDeDia(dia: string, sumarDias = 0): string | undefined {
  if (!diaValido(dia)) return undefined;
  const [a, m, d] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + sumarDias));
  return `${f.toISOString().slice(0, 10)}T00:00:00-05:00`;
}

/** Fecha y hora que escribió la persona (hora de Colombia) como instante con zona; `null` si no es una hora válida. */
export function instanteEnColombia(fecha: string, hora: string): string | null {
  if (!DIA_COLOMBIA.test(fecha) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const at = `${fecha}T${hora}:00-05:00`;
  return Number.isNaN(new Date(at).getTime()) ? null : at;
}

/** Hoy en Colombia, `AAAA-MM-DD` (el mínimo del selector de fecha). */
export const hoyEnColombia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

/** Los filtros puestos, o `null` si no hay ninguno (sin filtros no hay audiencia). */
export function filtrosDe(b: Borrador): FiltrosDeAudiencia | null {
  const f: FiltrosDeAudiencia = {};
  if (b.tagIds.length) f.tagIds = b.tagIds;
  if (b.stageIds.length) f.stageIds = b.stageIds;
  if (b.ownerIds.length) f.ownerIds = b.ownerIds;
  if (b.channelIds.length) f.channelIds = b.channelIds;
  const before = inicioDeDia(b.antes);
  // «Después del 30 de junio» = desde que termina ese día.
  const after = inicioDeDia(b.despues, 1);
  if (before || after) f.lastMessage = { ...(before ? { before } : {}), ...(after ? { after } : {}) };
  return Object.keys(f).length ? f : null;
}

export function audienciaDe(b: Borrador): AudienciaDeDifusion | null {
  if (b.modo === "TODOS") return { all: true };
  if (hayFechaInvalida(b)) return null;
  const filters = filtrosDe(b);
  const importId = archivoVigente(b)?.importId;
  return filters || importId ? { ...(filters ? { filters } : {}), ...(importId ? { importId } : {}) } : null;
}

/** La definición completa, o `null` si algo de los pasos anteriores aún no está listo. */
export function definicionDe(b: Borrador, plantilla: MessageTemplate | undefined): DefinicionDeDifusion | null {
  const name = b.name.trim();
  const audience = audienciaDe(b);
  if (!name || !b.channelId || !plantilla || !audience) return null;
  const variables: DefinicionDeDifusion["variables"] = {};
  const columnas = columnasDelArchivo(b);
  for (const slot of plantilla.structure.slots) {
    const origen = origenListo(slot, b.origenes[slot.key], columnas);
    if (!origen) return null;
    variables[slot.key] = origen;
  }
  if (plantilla.structure.headerMedia && plantilla.structure.needsMedia && !b.archivoId) return null;
  return {
    name,
    channelId: b.channelId,
    template: { name: plantilla.name, language: plantilla.language },
    variables,
    ...(b.archivoId && plantilla.structure.headerMedia ? { mediaFileId: b.archivoId } : {}),
    audience,
  };
}

/** Lo que se pone en cada hueco de la vista previa: el texto fijo tal cual o una marca de qué dato del contacto va ahí. */
export function valoresDeVista(t: MessageTemplate, b: Borrador): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const slot of t.structure.slots) {
    const e = b.origenes[slot.key];
    if (e?.tipo === "TEXT" && limpiar(e.texto)) valores[slot.key] = limpiar(e.texto);
    else if (e?.tipo === "COLUMN" && e.columna) valores[slot.key] = `‹${e.columna}›`;
    else if (e?.tipo === "FIELD:firstName") valores[slot.key] = "‹nombre›";
    else if (e?.tipo === "FIELD:name") valores[slot.key] = "‹nombre completo›";
  }
  return valores;
}

/** Aclaraciones bajo la vista previa: qué recibe quien no tiene el dato. */
export function notasDeVista(t: MessageTemplate, b: Borrador): string[] {
  return t.structure.slots.flatMap((slot) => {
    const e = b.origenes[slot.key];
    const reserva = e && (e.tipo.startsWith("FIELD") || e.tipo === "COLUMN") ? limpiar(e.reserva) : "";
    if (!reserva) return [];
    if (e!.tipo === "COLUMN") return e!.columna ? [`‹${e!.columna}› es el dato de la columna «${e!.columna}» del archivo. Si está vacía, recibe «${reserva}».`] : [];
    return [`${e!.tipo === "FIELD:name" ? "‹nombre completo›" : "‹nombre›"} es el dato de cada contacto. Si no lo tiene, recibe «${reserva}».`];
  });
}

const diaEnPalabras = (dia: string) => new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${dia}T00:00:00Z`));

/** Nombres con los que se dice cada filtro en el resumen (los que ya no existen no llegan aquí: se quitan antes). */
export interface NombresDeFiltros {
  etiquetas: { id: string; nombre: string }[];
  etapas: { id: string; nombre: string }[];
  responsables: { id: string; nombre: string }[];
  numeros: { id: string; nombre: string }[];
}

const yLista = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} o ${v[v.length - 1]}` : (v[0] ?? ""));

/** A quién va la difusión, en palabras, para el resumen del último paso. */
export function audienciaEnPalabras(b: Borrador, n: NombresDeFiltros): string {
  if (b.modo === "TODOS") return "todos los contactos";
  const de = (ids: string[], lista: { id: string; nombre: string }[]) => yLista(ids.map((id) => lista.find((o) => o.id === id)?.nombre).filter((x): x is string => !!x));
  const partes: string[] = [];
  if (b.tagIds.length) partes.push(`etiquetas ${de(b.tagIds, n.etiquetas)}`);
  if (b.stageIds.length) partes.push(`etapa ${de(b.stageIds, n.etapas)}`);
  if (b.ownerIds.length) partes.push(`responsable ${de(b.ownerIds, n.responsables)}`);
  if (b.channelIds.length) partes.push(`número ${de(b.channelIds, n.numeros)}`);
  if (diaValido(b.antes)) partes.push(`último mensaje antes del ${diaEnPalabras(b.antes)}`);
  if (diaValido(b.despues)) partes.push(`último mensaje después del ${diaEnPalabras(b.despues)}`);
  return partes.join("; ");
}

/** A quién va, en piezas, para que el resumen pueda aislar el nombre del archivo: «todos», los filtros en palabras y el archivo. */
export function destinoDe(b: Borrador, n: NombresDeFiltros): { todos: boolean; filtros: string; archivo: ArchivoConfirmado | null } {
  if (b.modo === "TODOS") return { todos: true, filtros: "", archivo: null };
  return { todos: false, filtros: audienciaEnPalabras(b, n), archivo: archivoVigente(b) };
}

/** Los datos de la plantilla que salen de una columna del archivo (se guarden o no ahora mismo: con «todos» el archivo no se usa). */
export function huecosConColumna(t: MessageTemplate, b: Borrador): string[] {
  return t.structure.slots.filter((s) => b.origenes[s.key]?.tipo === "COLUMN").map(slotLabel);
}
