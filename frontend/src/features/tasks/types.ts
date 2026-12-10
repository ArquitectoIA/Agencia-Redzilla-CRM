export interface Task {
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


export type TaskBucket = "overdue" | "today" | "upcoming" | "done" | "all";


export interface CreateTaskInput {
  title: string;
  dueAt: string;
  personId?: string;
  conversationId?: string;
  opportunityId?: string;
  assigneeId?: string;
  isNextAction?: boolean;
  reason?: string;
  isReminder?: boolean;
  onlyIfNoReply?: boolean;
}
