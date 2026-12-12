export type TaskKind = "CONTACTAR" | "CITA" | "SEGUIMIENTO" | "TAREA";
export type TaskTeam = "VENTAS" | "SOPORTE" | "OTROS";

export interface Task {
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
  person?: { id: string; name: string | null } | null;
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
  isNextAction?: boolean;
  reason?: string;
  isReminder?: boolean;
  onlyIfNoReply?: boolean;
}
