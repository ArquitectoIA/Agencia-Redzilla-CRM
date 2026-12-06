/** `DRAFT` existe en el servidor pero no se usa (no hay borradores): no se muestra. */
export type BroadcastStatus = "SCHEDULED" | "SENDING" | "FINISHED" | "CANCELED";

/** Por qué se canceló. Vacío cuando una cancelación automática no tiene un motivo que mostrar. */
export type CancelReason = "MANUAL" | "TEMPLATE" | "CHANNEL" | "PERMISSION";

export interface Counters {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
  pending: number;
}

export type Percentages = Record<"sent" | "delivered" | "read" | "failed" | "replied", number>;

/** Una fila de `GET /api/broadcasts`. */
export interface Broadcast {
  id: string;
  name: string;
  status: BroadcastStatus;
  cancelReason: CancelReason | null;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  counters: Counters;
  percentages: Percentages;
}

/** Lo que trae el aviso en vivo `broadcast.updated`: solo estado y números. */
export interface BroadcastNotice {
  id: string;
  status: BroadcastStatus;
  counters: Counters;
  percentages: Percentages;
}

/** `GET /api/broadcasts/access`. */
export interface BroadcastsAccess {
  canSend: boolean;
  canConfigure: boolean;
}

export const STATUS_LABEL: Record<BroadcastStatus, string> = {
  SCHEDULED: "Programada",
  SENDING: "Enviando",
  FINISHED: "Terminada",
  CANCELED: "Cancelada",
};

/** El servidor puede traer un estado que esta versión no conoce (o `DRAFT`, que no se usa): nunca una insignia vacía. */
export const etiquetaDeEstado = (status: string) => (STATUS_LABEL as Record<string, string>)[status] ?? "Estado desconocido";

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  MANUAL: "Se canceló a mano",
  TEMPLATE: "La plantilla ya no estaba disponible",
  CHANNEL: "El canal ya no estaba conectado",
  PERMISSION: "Quien la creó ya no podía enviar difusiones",
};

// ───────────── Crear una difusión (asistente de nueva difusión) ─────────────

/** De dónde sale el valor de un hueco. `column` es el título exacto de la columna del archivo confirmado. */
export type OrigenDeHueco = { kind: "FIELD"; field: "firstName" | "name"; fallback: string } | { kind: "TEXT"; text: string } | { kind: "COLUMN"; column: string; fallback: string };

export interface FiltrosDeAudiencia {
  tagIds?: string[];
  stageIds?: string[];
  ownerIds?: string[];
  channelIds?: string[];
  lastMessage?: { before?: string; after?: string };
}

/** «Todos» va solo; los filtros y el archivo confirmado (`importId`) se suman sin repetir personas. */
export type AudienciaDeDifusion = { filters?: FiltrosDeAudiencia; importId?: string } | { all: true };

/** Lo que mandan `POST /api/broadcasts/preview` y `POST /api/broadcasts` (este, además, con `consent`, `requestKey` y `at`). */
export interface DefinicionDeDifusion {
  name: string;
  channelId: string;
  template: { name: string; language: string };
  variables: Record<string, OrigenDeHueco>;
  mediaFileId?: string;
  audience: AudienciaDeDifusion;
}

export interface EnvioDeDifusion extends DefinicionDeDifusion {
  consent: true;
  requestKey: string;
  at?: string;
}

export type MotivoDeExclusion = "NO_IDENTIFIER" | "OPTED_OUT" | "BLOCKED";
export type FaltaDeDifusion = "TEMPLATE" | "VARIABLES" | "MEDIA" | "AUDIENCE" | "AUDIENCE_TOO_LARGE";

/** `POST /api/broadcasts/preview`: cuántos reciben, cuántos quedan fuera y por qué, y el tope. */
export interface VistaPreviaDeDifusion {
  missing: FaltaDeDifusion[];
  recipients: number;
  excluded: Record<MotivoDeExclusion, number>;
  cap: number;
  over: number;
}

export const MOTIVO_DE_EXCLUSION: Record<MotivoDeExclusion, (n: number) => string> = {
  NO_IDENTIFIER: (n) => `${n} sin número de WhatsApp`,
  OPTED_OUT: (n) => `${n} ${n === 1 ? "dado" : "dados"} de baja`,
  BLOCKED: (n) => `${n} ${n === 1 ? "bloqueado" : "bloqueados"}`,
};

// ───────────── Contactos desde un archivo (.xlsx o .csv) ─────────────

/** `POST /api/broadcasts/imports/read`. Las columnas se identifican por su título (únicos dentro del archivo). */
export interface LecturaDeArchivo {
  importId: string;
  fileName: string;
  columns: string[];
  sample: string[][];
  rows: number;
  suggested: { phoneColumn?: string; nameColumn?: string };
}

export type MotivoDeRechazo = "NO_PHONE" | "DUPLICATE" | "NOT_LOADED";

/** `POST /api/broadcasts/imports/:id/confirm`. */
export interface ConfirmacionDeArchivo {
  importId: string;
  accepted: number;
  rejectedCount: number;
  rejected: { row: number; reason: string }[];
  truncated: boolean;
  phoneColumn: string;
  nameColumn: string | null;
  tag: { id: string; name: string };
}

/** Tres motivos, en palabras sencillas. Lo que esta versión no conoce se dice igual que «no se pudo cargar». */
const NO_SE_PUDO = "No se pudo cargar este contacto.";
export const MOTIVO_DE_RECHAZO: Record<MotivoDeRechazo, string> = {
  NO_PHONE: "No tiene teléfono: la celda del teléfono está vacía.",
  DUPLICATE: "Repetido: ese teléfono ya estaba antes en el archivo.",
  NOT_LOADED: NO_SE_PUDO,
};
export const motivoDeRechazo = (reason: string) => (MOTIVO_DE_RECHAZO as Record<string, string>)[reason] ?? NO_SE_PUDO;
