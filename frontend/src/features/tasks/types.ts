import type { ChannelType } from "@/features/inbox/types";

export type TaskKind = "CONTACTAR" | "CITA" | "SEGUIMIENTO" | "TAREA";
export type TaskTeam = "VENTAS" | "SOPORTE" | "OTROS";

export type TaskPriority = "ALTA" | "MEDIA" | "BAJA";
export type TaskRepeat = "SEMANAL" | "MENSUAL";

/** Lo justo de una tarea para medir el cumplimiento. */
export interface TaskCumplimiento {
  assigneeId: string;
  team: TaskTeam | null;
  status: "OPEN" | "DONE" | "DISMISSED";
  dueAt: string;
  completedAt: string | null;
}

export interface TaskCambio {
  en: string;
  por: string | null;
  accion: string;
  detalle: string | null;
}

export interface Task {
  outcome?: string | null;
  discardReason?: string | null;
  /** El asesor pidió descartarla y falta la aprobación. */
  discardRequestedAt?: string | null;
  pinned?: boolean;
  history?: TaskCambio[] | null;
  notes?: string | null;
  priority?: TaskPriority | null;
  repeat?: TaskRepeat | null;
  kind?: TaskKind | null;
  team?: TaskTeam | null;
  id: string;
  title: string;
  dueAt: string;
  status: "OPEN" | "DONE" | "DISMISSED";
  personId: string | null;
  conversationId: string | null;
  opportunityId: string | null;
  assigneeId: string;
  isNextAction: boolean;
  suggestedByAi: boolean;
  reason: string | null;
  /** Recordatorio personal: avisa a su responsable a la hora indicada. */
  isReminder?: boolean;
  /** Solo avisa si el cliente no ha escrito desde que se creó. */
  onlyIfNoReply?: boolean;
  completedAt: string | null;
  createdAt?: string;
  person?: { id: string; name: string | null; avatarUrl?: string | null; canal?: ChannelType | null } | null;
}


export type TaskBucket = "overdue" | "today" | "upcoming" | "open" | "done" | "all";


export interface CreateTaskInput {
  title: string;
  dueAt: string;
  personId?: string;
  conversationId?: string;
  opportunityId?: string;
  assigneeId?: string;
  kind?: TaskKind;
  team?: TaskTeam | null;
  notes?: string | null;
  priority?: TaskPriority | null;
  repeat?: TaskRepeat | null;
  isNextAction?: boolean;
  reason?: string;
  isReminder?: boolean;
  onlyIfNoReply?: boolean;
}
