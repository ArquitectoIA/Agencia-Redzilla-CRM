import type { AiState } from "@/features/inbox/types";

export type StageKind = "OPEN" | "WON" | "LOST";

export interface Stage {
  id: string;
  pipelineId: string;
  name: string;
  position: number;
  probability: number;
  staleDays: number;
  kind: StageKind;
  isQualified: boolean;
  color: string | null;
  /** Columna libre (de proceso): sin probabilidad ni dinero a la vista. */
  flow?: boolean;
}

export type PipelineKind = "SALES" | "FREE";

export interface Pipeline {
  id: string;
  name: string;
  isDefault: boolean;
  /** De ventas (dinero y cierre) o libre (procesos). */
  kind?: PipelineKind;
  position?: number;
  /** El número (canal) del embudo: cada número tiene como máximo uno. */
  channelId?: string | null;
  channel?: { id: string; type: CanalDelChat; name: string; displayIdentifier: string | null } | null;
  stages: Stage[];
  /** Cuántas oportunidades tiene (para avisar al borrarlo). */
  _count?: { opportunities: number };
}

export interface Opportunity {
  id: string;
  pipelineId: string;
  stageId: string;
  personId: string;
  conversationId: string | null;
  ownerId: string | null;
  title: string;
  value: number;
  currency: string;
  score: number | null;
  stageEnteredAt: string;
  closedAt: string | null;
  lostReason: string | null;
  createdAt: string;
  updatedAt: string;
  stage?: Stage;
}

export type CanalDelChat = "WHATSAPP" | "WEBCHAT" | "INSTAGRAM" | "MESSENGER" | "TELEGRAM" | "TIKTOK";

export interface BoardCard extends Opportunity {
  daysInStage: number;
  isStale: boolean;
  /** Usuario de WhatsApp (sin @), si la persona lo tiene. */
  waUsername: string | null;
  /** El chat vinculado: canal, asesor asignado y últimas actividades. */
  conversation: { id: string; channelType: CanalDelChat; channelName: string; assigneeId: string | null; lastMessageAt: string; lastInboundAt: string | null; aiEnabled: boolean; aiState: AiState } | null;
  /** Lo último que se escribió en el chat: quién (cliente, IA o asesor) y cuándo. */
  lastMessage: { type: string; preview: string; direction: "INBOUND" | "OUTBOUND"; senderType: "CONTACT" | "USER" | "AI" | "SYSTEM"; senderUserId: string | null; createdAt: string } | null;
  /** La tarea abierta que vence primero, si hay. */
  nextTask: { title: string; dueAt: string } | null;
  /** ¿La marqué con la estrella? (la estrella es de cada persona) */
  favorite: boolean;
  /** ¿La archivé yo? */
  archived: boolean;
  person: { id: string; name: string | null; blockedAt: string | null; identifiers: { type: string; value: string }[]; tags: { tag: { id: string; name: string; color: string } }[] };
}

/** Un contacto que aún no está en el embudo y se puede agregar a mano. */
export interface ContactoDisponible {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  identifiers: { type: string; value: string }[];
}

export interface BoardColumn {
  stage: Stage;
  cards: BoardCard[];
  count: number;
  total: number;
  expected: number;
}

export interface Board {
  pipeline: Pipeline;
  columns: BoardColumn[];
}

export interface MoveInput {
  stageId: string;
  value?: number;
  lostReason?: string;
  lostNote?: string;
}

/** Filtros del tablero tal como los pide el servidor. */
export interface BoardQuery {
  pipelineId?: string;
  ownerId?: string;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  interactionFrom?: string;
  interactionTo?: string;
  seenFrom?: string;
  seenTo?: string;
  channel?: CanalDelChat;
  tagId?: string;
  onlyStale?: boolean;
  onlyFavorites?: boolean;
  onlyArchived?: boolean;
}
