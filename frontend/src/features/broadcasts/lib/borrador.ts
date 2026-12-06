import type { Channel } from "@/features/settings/api/settings.service";
import type { MessageTemplate, TemplateSlot } from "@/features/inbox/types";
import { slotLabel } from "@/features/inbox/lib/plantillas";
import type { AudienciaDeDifusion, DefinicionDeDifusion, FiltrosDeAudiencia, OrigenDeHueco } from "../types";

/**
 * Lo que la persona va poniendo en el asistente. Vive solo en la pantalla: nada se guarda (ni en el servidor ni en el
 * navegador) hasta que se envía o se programa.
 */
export type TipoDeOrigen = "" | "FIELD:firstName" | "FIELD:name" | "TEXT";

export interface OrigenEditable {
  tipo: TipoDeOrigen;
  reserva: string;
  texto: string;
}

export interface Borrador {
  name: string;
  channelId: string;
  /** `nombre|idioma` de la plantilla elegida. */
  plantilla: string;
  origenes: Record<string, OrigenEditable>;
  archivoId: string | null;
  modo: "FILTROS" | "TODOS";
  tagIds: string[];
  stageIds: string[];
  ownerIds: string[];
  channelIds: string[];
  /** `AAAA-MM-DD`, día de Colombia. */
  antes: string;
  despues: string;
}

export const BORRADOR_VACIO: Borrador = { name: "", channelId: "", plantilla: "", origenes: {}, archivoId: null, modo: "FILTROS", tagIds: [], stageIds: [], ownerIds: [], channelIds: [], antes: "", despues: "" };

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

/** El origen de un hueco ya listo para mandar; `null` si le falta algo. */
export function origenListo(slot: TemplateSlot, e: OrigenEditable | undefined): OrigenDeHueco | null {
  if (!e || !e.tipo) return null;
  const tope = TOPE_HUECO[slot.component];
  if (e.tipo === "TEXT") {
    const text = limpiar(e.texto);
    return text && text.length <= Math.min(TOPE_TEXTO, tope) ? { kind: "TEXT", text } : null;
  }
  const fallback = limpiar(e.reserva);
  return fallback && fallback.length <= Math.min(TOPE_RESERVA, tope) ? { kind: "FIELD", field: e.tipo === "FIELD:name" ? "name" : "firstName", fallback } : null;
}

/** Qué falta en el paso 2, con el nombre que ve la persona. */
export function faltasDeDatos(t: MessageTemplate, b: Borrador): string[] {
  const faltas = t.structure.slots.filter((s) => !origenListo(s, b.origenes[s.key])).map(slotLabel);
  if (t.structure.headerMedia && t.structure.needsMedia && !b.archivoId) faltas.push(`${t.structure.headerMedia === "IMAGE" ? "la" : "el"} ${NOMBRE_ARCHIVO[t.structure.headerMedia]}`);
  return faltas;
}

export const NOMBRE_ARCHIVO = { IMAGE: "imagen", VIDEO: "video", DOCUMENT: "documento" } as const;

const DIA_COLOMBIA = /^\d{4}-\d{2}-\d{2}$/;

/** El comienzo de un día de Colombia (UTC-5, sin horario de verano), como instante con zona. */
export function inicioDeDia(dia: string, sumarDias = 0): string | undefined {
  if (!DIA_COLOMBIA.test(dia)) return undefined;
  const [a, m, d] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + sumarDias));
  if (Number.isNaN(f.getTime())) return undefined;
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
  const filters = filtrosDe(b);
  return filters ? { filters } : null;
}

/** La definición completa, o `null` si algo de los pasos anteriores aún no está listo. */
export function definicionDe(b: Borrador, plantilla: MessageTemplate | undefined): DefinicionDeDifusion | null {
  const name = b.name.trim();
  const audience = audienciaDe(b);
  if (!name || !b.channelId || !plantilla || !audience) return null;
  const variables: DefinicionDeDifusion["variables"] = {};
  for (const slot of plantilla.structure.slots) {
    const origen = origenListo(slot, b.origenes[slot.key]);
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
    else if (e?.tipo === "FIELD:firstName") valores[slot.key] = "‹nombre›";
    else if (e?.tipo === "FIELD:name") valores[slot.key] = "‹nombre completo›";
  }
  return valores;
}

/** Aclaraciones bajo la vista previa: qué recibe quien no tiene el dato. */
export function notasDeVista(t: MessageTemplate, b: Borrador): string[] {
  return t.structure.slots.flatMap((slot) => {
    const e = b.origenes[slot.key];
    const reserva = e && e.tipo.startsWith("FIELD") ? limpiar(e.reserva) : "";
    if (!reserva) return [];
    return [`${e!.tipo === "FIELD:name" ? "‹nombre completo›" : "‹nombre›"} es el dato de cada contacto. Si no lo tiene, recibe «${reserva}».`];
  });
}
