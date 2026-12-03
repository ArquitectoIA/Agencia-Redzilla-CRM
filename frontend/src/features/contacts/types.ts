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
};
