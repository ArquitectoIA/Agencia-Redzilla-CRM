import { api } from "@/lib/api/client";

export type InformePeriodo = "today" | "7d" | "30d";

export interface Overview {
  period: { key: InformePeriodo; days: number; from: string; to: string };
  currency: string;
  kpis: {
    newContacts: { value: number; change: number };
    conversations: { value: number; change: number };
    firstResponseMinutes: { value: number | null; previous: number | null };
    wonValue: { value: number; count: number; change: number };
    conversionRate: { value: number };
  };
  goal: { target: number | null; achieved: number; expected: number };
  pipeline: { openValue: number; expectedValue: number; openCount: number };
  funnel: { stageId: string; name: string; kind: string; color: string | null; count: number; value: number }[];
  daily: { day: string; inbound: number; outbound: number }[];
  /** Nulo para el asesor: lo de la IA es de toda la cuenta. */
  ai: { resolvedWithoutHuman: number; handedOff: number; usage: { callsUsed: number; callsAllowed: number; percentOfPlan: number | null; ownKeys: boolean } } | null;
  /** Tareas hechas por Redzy (registro de D2). `available: false` mientras ese registro no exista. */
  redzy: { available: boolean; tasksDone: number } | null;
  sources: { source: string; conversations: number }[];
}

export interface TeamRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  presence: "ONLINE" | "BUSY" | "OFFLINE";
  attentionScore: number;
  conversations: number;
  firstResponseMinutes: number | null;
  wonCount: number;
  wonValue: number;
  slaBreaches: number;
}

export interface Attention {
  overdueConversations: { id: string; slaDueAt: string; person: { name: string | null }; assigneeId: string | null }[];
  unassigned: { id: string; lastMessageAt: string; person: { name: string | null } }[];
  overdueTasks: { id: string; title: string; dueAt: string; conversationId: string | null; personId: string | null; person: { name: string | null } | null }[];
  todayTasks: { id: string; title: string; dueAt: string; conversationId: string | null; personId: string | null; person: { name: string | null } | null }[];
  staleOpportunities: { id: string; title: string; days: number; stage: string }[];
  unansweredCount: number;
}

export const analyticsService = {
  overview: (period: InformePeriodo) => api.get<Overview>("/analytics/overview", { query: { period } }),
  team: (period: InformePeriodo) => api.get<TeamRow[]>("/analytics/team", { query: { period } }),
  attention: () => api.get<Attention>("/analytics/attention"),
};
