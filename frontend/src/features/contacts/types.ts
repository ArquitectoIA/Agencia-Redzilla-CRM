import type { ConversationListItem } from "@/features/inbox/types";
import type { Opportunity } from "@/features/pipeline/types";
import type { Task } from "@/features/tasks";

/** Género de la persona; sin dato es «Desconocido». */
export type PersonGender = "FEMALE" | "MALE" | "OTHER";

export interface ContactListItem {
  id: string;
  name: string | null;
  ownerId: string | null;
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

export interface ContactProfile {
  person: Person;
  conversations: ConversationListItem[];
  opportunities: Opportunity[];
  tasks: Task[];
  timeline: { type: "conversation" | "opportunity" | "task" | "note" | "identity"; at: string; title: string; refId: string }[];
  stats: { totalWon: number; avgTicket: number; purchases: number };
}

/** Datos que se pueden llevar a un archivo al exportar; las llaves son las del servidor. */
export type ExportColumnKey = "name" | "firstName" | "lastName" | "gender" | "phone" | "email" | "city" | "language" | "tags" | "owner" | "createdAt" | "updatedAt" | "consent" | "optedOut";

export const EXPORT_GROUPS: { title: string; columns: { key: ExportColumnKey; label: string }[] }[] = [
  {
    title: "Quién es",
    columns: [
      { key: "name", label: "Nombre" },
      { key: "firstName", label: "Nombres" },
      { key: "lastName", label: "Apellidos" },
      { key: "gender", label: "Género" },
    ],
  },
  {
    title: "Cómo contactarlo",
    columns: [
      { key: "phone", label: "Teléfono" },
      { key: "email", label: "Correo" },
      { key: "city", label: "Ciudad" },
      { key: "language", label: "Idioma" },
    ],
  },
  {
    title: "En el CRM",
    columns: [
      { key: "tags", label: "Etiquetas" },
      { key: "owner", label: "Responsable" },
      { key: "consent", label: "Consentimiento" },
      { key: "optedOut", label: "No contactar" },
    ],
  },
  {
    title: "Fechas",
    columns: [
      { key: "createdAt", label: "Fecha de creación" },
      { key: "updatedAt", label: "Última actividad" },
    ],
  },
];

export const EXPORT_DEFAULT: ExportColumnKey[] = ["name", "phone", "email", "city", "tags", "owner", "updatedAt"];

/** Qué columna del archivo es cada dato (posición desde 0, o `null` si no se usa). */
export interface ImportMapping {
  phone: number | null;
  name: number | null;
  email: number | null;
  city: number | null;
  tags: number | null;
}
export const IMPORT_FIELD_LABEL: Record<keyof ImportMapping, string> = { phone: "Teléfono", name: "Nombre", email: "Correo", city: "Ciudad", tags: "Etiquetas" };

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
}

export const IDENTIFIER_LABEL: Record<string, string> = {
  PHONE: "Teléfono",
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
