import type { ConversationListItem } from "@/features/inbox/types";
import type { Opportunity } from "@/features/pipeline/types";
import type { Task } from "@/features/tasks";

/** Género de la persona; sin dato es «Desconocido». */
export type PersonGender = "FEMALE" | "MALE" | "OTHER";

/** Estado del cliente. */
export type PersonStatus = "NEW" | "INTERESTED" | "CUSTOMER" | "LOST";
export const STATUS_ORDER: PersonStatus[] = ["NEW", "INTERESTED", "CUSTOMER", "LOST"];
export const STATUS_LABEL: Record<PersonStatus, string> = { NEW: "Nuevo", INTERESTED: "Interesado", CUSTOMER: "Cliente", LOST: "Perdido" };
export const STATUS_COLOR: Record<PersonStatus, string> = { NEW: "#6366f1", INTERESTED: "#d97706", CUSTOMER: "#16a34a", LOST: "#dc2626" };

/** De dónde llegó la persona la primera vez. */
export type PersonSource = "WHATSAPP" | "WEBCHAT" | "INSTAGRAM" | "MESSENGER" | "TELEGRAM" | "TIKTOK" | "META_AD" | "IMPORT" | "MANUAL" | "API";
export const SOURCE_ORDER: PersonSource[] = ["WHATSAPP", "META_AD", "INSTAGRAM", "MESSENGER", "WEBCHAT", "TELEGRAM", "TIKTOK", "IMPORT", "MANUAL", "API"];
export const SOURCE_LABEL: Record<PersonSource, string> = {
  WHATSAPP: "WhatsApp",
  WEBCHAT: "Chat web",
  INSTAGRAM: "Instagram",
  MESSENGER: "Messenger",
  TELEGRAM: "Telegram",
  TIKTOK: "TikTok",
  META_AD: "Anuncio de Meta",
  IMPORT: "Importación",
  MANUAL: "Manual",
  API: "API",
};
export const SOURCE_COLOR: Record<PersonSource, string> = {
  WHATSAPP: "#16a34a",
  WEBCHAT: "#0891b2",
  INSTAGRAM: "#c026d3",
  MESSENGER: "#2563eb",
  TELEGRAM: "#0284c7",
  TIKTOK: "#111827",
  META_AD: "#2563eb",
  IMPORT: "#7c3aed",
  MANUAL: "#64748b",
  API: "#64748b",
};
/** Valor especial de los filtros: sin responsable / sin origen conocido. */
export const NONE = "NONE";

/** Filtros de la lista de contactos. */
export interface ContactFilters {
  search: string;
  tagIds: string[];
  tagMode: "any" | "all";
  statuses: PersonStatus[];
  sources: (PersonSource | typeof NONE)[];
  /** Solo los marcados con la estrella «Seguimiento». */
  followUp: boolean;
  /** Un responsable, `NONE` (sin responsable) o vacío (todos). */
  /** Los asesores elegidos (puede incluir `NONE` para «Sin asignar»). */
  ownerIds: string[];
  /** Una línea (canal conectado): vacío = todas. */
  channelId: string;
  /** Qué fecha mira el rango: cuándo entró el contacto o cuándo fue su último mensaje. */
  dateField: "created" | "lastMessage";
  /** Rango de días (AAAA-MM-DD, en la hora de quien mira). Cualquiera de los dos puede estar vacío. */
  from: string;
  to: string;
}
export const EMPTY_FILTERS: ContactFilters = { search: "", tagIds: [], tagMode: "any", statuses: [], sources: [], ownerIds: [], followUp: false, channelId: "", dateField: "created", from: "", to: "" };
/** Los filtros que la persona puso a mano: la pestaña de número (canal) es una vista, no cuenta. */
export const countUserFilters = (f: ContactFilters) => countActiveFilters(f) - (f.channelId ? 1 : 0);
export const countActiveFilters = (f: ContactFilters) => f.tagIds.length + f.statuses.length + f.sources.length + f.ownerIds.length + (f.from || f.to ? 1 : 0) + (f.channelId ? 1 : 0) + (f.followUp ? 1 : 0);

/** Cifras de la parte de arriba de la lista. */
export interface ContactStats {
  total: number;
  channels: { id: string; type: string; name: string; displayIdentifier: string | null; /** Contactos que han chateado por esta línea. */ total: number; /** Solo WhatsApp: por la API oficial o en coexistencia. */ mode: "API" | "COEXISTENCE" | null }[];
}

export interface ContactListItem {
  id: string;
  name: string | null;
  ownerId: string | null;
  /** Personas asignadas además del responsable principal. */
  assigneeIds: string[];
  status: PersonStatus;
  /** Desde cuándo está en ese estado (vacío: desde que se creó) */
  statusChangedAt?: string | null;
  /** Marcado con la estrella «Seguimiento» */
  followUp?: boolean;
  /** Línea a la que se cargó al importarlo. */
  lineId?: string | null;
  source: PersonSource | null;
  city: string | null;
  score: number | null;
  createdAt: string;
  updatedAt: string;
  identifiers: { type: string; value: string }[];
  tags: { source: "MANUAL" | "AI"; tag: { id: string; name: string; color: string } }[];
}

export interface Identifier {
  id: string;
  type: string;
  value: string;
  scope: string;
  method: "EXACT" | "DECLARED" | "BRIDGE" | "MANUAL";
  retiredAt?: string | null;
  createdAt: string;
}

export interface Person extends ContactListItem {
  language: string | null;
  summary: string | null;
  qualification: { key: string; answer: string; quote: string; source?: string }[] | null;
  customFields: Record<string, unknown>;
  consentAt: string | null;
  optedOutAt: string | null;
  identifiers: Identifier[];
  notes: { id: string; body: string; pinned: boolean; authorId: string; createdAt: string }[];
  suggestions: { id: string; personId: string; candidateId: string; reason: string }[];
}

export type CallOutcome = "STARTED" | "ANSWERED" | "NO_ANSWER" | "BUSY" | "VOICEMAIL" | "WRONG_NUMBER";
export type CallDirection = "OUTBOUND" | "INBOUND";
export const CALL_OUTCOME_LABEL: Record<CallOutcome, string> = { STARTED: "Sin anotar", ANSWERED: "Contestó", NO_ANSWER: "No contestó", BUSY: "Ocupado", VOICEMAIL: "Buzón de voz", WRONG_NUMBER: "Número equivocado" };
export interface PersonCall {
  id: string;
  userId: string;
  direction: CallDirection;
  outcome: CallOutcome;
  durationSec: number | null;
  notes: string | null;
  calledAt: string;
}

/** Un mensaje destacado por el equipo en un chat de esta persona. */
export interface MensajeDestacado {
  id: string;
  conversationId: string;
  channelName: string;
  direction: "IN" | "OUT";
  type: string;
  body: string | null;
  at: string;
  starredAt: string;
}

export type MediaKind = "image" | "video" | "audio" | "document" | "link";
export interface PersonMediaItem {
  id: string;
  kind: MediaKind;
  conversationId: string;
  messageId: string;
  at: string;
  direction: "IN" | "OUT";
  channelName: string;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
}
export interface PersonMedia {
  items: PersonMediaItem[];
  counts: Record<MediaKind, number>;
  truncated: boolean;
}

export interface ContactProfile {
  person: Person;
  conversations: ConversationListItem[];
  opportunities: Opportunity[];
  tasks: Task[];
  calls: PersonCall[];
  timeline: { type: "conversation" | "opportunity" | "task" | "note" | "identity" | "call"; at: string; title: string; refId: string }[];
  stats: { totalWon: number; avgTicket: number; purchases: number };
}

/** Datos que se pueden llevar a un archivo al exportar; las llaves son las del servidor. */
/** Lo que se lleva cada contacto además de sus datos: mensajes y archivos del chat. */
export interface ExportMedia {
  messages?: boolean;
  images?: boolean;
  videos?: boolean;
  audios?: boolean;
  documents?: boolean;
  links?: boolean;
}

export const EXPORT_MEDIA_OPCIONES: { key: keyof ExportMedia; label: string }[] = [
  { key: "messages", label: "Mensajes de texto" },
  { key: "images", label: "Imágenes" },
  { key: "videos", label: "Videos" },
  { key: "audios", label: "Audios" },
  { key: "documents", label: "Documentos" },
  { key: "links", label: "Enlaces" },
];

export type ExportColumnKey = "status" | "source" | "name" | "firstName" | "lastName" | "gender" | "phone" | "email" | "city" | "language" | "tags" | "owner" | "createdAt" | "updatedAt" | "consent" | "optedOut";

export const EXPORT_GROUPS: { title: string; columns: { key: ExportColumnKey; label: string }[] }[] = [
  {
    title: "",
    columns: [
      { key: "name", label: "Nombre" },
      { key: "phone", label: "Celular" },
      { key: "email", label: "Correo" },
      { key: "city", label: "Ciudad" },
    ],
  },
  {
    title: "Filtros CRM",
    columns: [
      { key: "tags", label: "Etiquetas" },
      { key: "status", label: "Embudo" },
      { key: "source", label: "Origen" },
      { key: "owner", label: "Responsable" },
    ],
  },
];

/** «Datos Principales»: lo mínimo para identificar y ubicar a cada cliente. */
export const EXPORT_BASICOS: ExportColumnKey[] = ["name", "phone", "source", "tags"];

export const EXPORT_DEFAULT: ExportColumnKey[] = ["name", "phone", "email", "city", "tags", "status", "source", "owner", "updatedAt"];

/** Qué hace una acción masiva (lo que entiende el servidor). */
export type BulkAction = { type: "addTag"; tagId: string } | { type: "removeTag"; tagId: string } | { type: "assign"; ownerId: string | null } | { type: "status"; status: PersonStatus };

/** Qué columna del archivo es cada dato (posición desde 0, o `null` si no se usa). */
export interface ImportMapping {
  phone: number | null;
  name: number | null;
  email: number | null;
  city: number | null;
  tags: number | null;
}
export const IMPORT_FIELD_LABEL: Record<keyof ImportMapping, string> = { phone: "Celular", name: "Nombre", email: "Correo", city: "Ciudad", tags: "Etiquetas" };

export interface ContactSource {
  id: string;
  name: string;
  url: string;
  kind: "GOOGLE_SHEET" | "LINK";
  tag: { id: string; name: string } | null;
  everyMinutes: number;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
  lastStatus: "OK" | "ERROR" | null;
  lastError: string | null;
  lastSummary: { accepted: number; created: number; existing: number; rejectedCount: number } | null;
  failures: number;
}
export const SOURCE_INTERVALS: { value: number; label: string }[] = [
  { value: 15, label: "Cada 15 minutos" },
  { value: 30, label: "Cada 30 minutos" },
  { value: 60, label: "Cada hora" },
  { value: 360, label: "Cada 6 horas" },
  { value: 1440, label: "Una vez al día" },
];

export interface ImportPreview {
  columns: string[];
  sample: string[][];
  rowCount: number;
  suggested: ImportMapping;
}

export interface ImportSummary {
  accepted: number;
  created: number;
  existing: number;
  rejectedCount: number;
  rejected: { row: number; reason: "NO_PHONE" | "DUPLICATE" | "NOT_LOADED" }[];
  truncated: boolean;
  tag: { id: string; name: string };
  /** Todas las etiquetas que recibió la carga. */
  tags: { id: string; name: string }[];
  /** La carga que se puede deshacer unos minutos (null si no creó contactos nuevos). */
  batch?: ImportBatch | null;
}

/** Qué encontró la revisión de un archivo antes de importarlo. */
export interface ImportCheck {
  total: number;
  willCreate: number;
  existing: number;
  noPhone: number;
  invalid: number;
  duplicates: number;
  issues: { row: number; name: string; phone: string; reason: "NO_PHONE" | "INVALID" | "DUPLICATE" }[];
  truncated: boolean;
}

/** Una línea del historial de cargas y descargas. */
export interface Transfer {
  id: string;
  kind: "IMPORT" | "EXPORT" | "UNDO";
  at: string;
  userName: string | null;
  file: string | null;
  count: number;
  created: number | null;
  rejected: number | null;
}

/** Una carga de contactos que todavía se puede deshacer. */
export interface ImportBatch {
  id: string;
  created: number;
  createdAt: string;
  expiresAt: string;
  /** Segundos que quedan para deshacerla (con el reloj del servidor). */
  remainingSeconds: number;
}

export const IDENTIFIER_LABEL: Record<string, string> = {
  PHONE: "Celular",
  BSUID: "BSUID (WhatsApp)",
  PARENT_BSUID: "BSUID padre",
  IGSID: "Instagram",
  PSID: "Messenger",
  TIKTOK_ID: "TikTok",
  TELEGRAM_ID: "Telegram",
  EMAIL: "Correo",
  VISIT_ID: "Visita web",
  WA_USERNAME: "Usuario de WhatsApp",
};

/** Países para los teléfonos que vienen sin código en una carga (el mismo listado que valida el servidor). */
export const PAISES_TELEFONO: { code: string; name: string }[] = [
  { code: "57", name: "Colombia" },
  { code: "52", name: "México" },
  { code: "1", name: "Estados Unidos / Canadá" },
  { code: "54", name: "Argentina" },
  { code: "55", name: "Brasil" },
  { code: "56", name: "Chile" },
  { code: "51", name: "Perú" },
  { code: "593", name: "Ecuador" },
  { code: "58", name: "Venezuela" },
  { code: "591", name: "Bolivia" },
  { code: "595", name: "Paraguay" },
  { code: "598", name: "Uruguay" },
  { code: "507", name: "Panamá" },
  { code: "506", name: "Costa Rica" },
  { code: "502", name: "Guatemala" },
  { code: "503", name: "El Salvador" },
  { code: "504", name: "Honduras" },
  { code: "505", name: "Nicaragua" },
  { code: "34", name: "España" },
];

/** Estado de un cobro recurrente: al día, por vencer (faltan 5 días o menos), vence hoy o vencido. */
export type BillingState = "PAID_UP" | "DUE_SOON" | "DUE_TODAY" | "OVERDUE";
export interface BillingPlan {
  id: string;
  name: string;
  amount: number;
  currency: string;
  everyMonths: number;
  dueDay: number;
  /** Próxima fecha de pago, «AAAA-MM-DD» */
  nextDue: string;
  active: boolean;
  notes: string | null;
  state: BillingState;
  daysToDue: number;
  overdueCycles: number;
  /** Lo que se debe hoy por este cobro */
  pending: number;
}
export interface BillingPayment {
  id: string;
  planId: string | null;
  amount: number;
  currency: string;
  paidAt: string;
  cycles: number;
  note: string | null;
  recordedById: string | null;
}
export interface BillingOverview {
  today: string;
  plans: BillingPlan[];
  /** Saldo pendiente por moneda */
  pending: Record<string, number>;
  payments: BillingPayment[];
}
export const BILLING_INTERVALS = [
  { value: 1, label: "Cada mes" },
  { value: 2, label: "Cada 2 meses" },
  { value: 3, label: "Cada 3 meses" },
  { value: 6, label: "Cada 6 meses" },
  { value: 12, label: "Cada año" },
] as const;

/** Un cambio anotado en la ficha de la persona. */
export interface PersonChange {
  id: string;
  action: string;
  actorId: string | null;
  diff: Record<string, unknown> | null;
  at: string;
}

/** Avance en vivo de una exportación con chats: cada línea es un contacto o un archivo que va entrando al zip (la más nueva primero). */
export type AvanceExportacion = {
  total: number;
  hechos: number;
  terminado: boolean;
  recientes: { tipo: "chat" | "archivo"; texto: string; detalle: string }[];
};
