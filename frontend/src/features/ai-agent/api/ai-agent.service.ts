import { api } from "@/lib/api/client";

export type Provider = "anthropic" | "openai" | "gemini" | "openrouter" | "groq" | "mock";

export interface ProviderCatalogEntry {
  provider: Provider;
  label: string;
  /** Tiene plan gratuito que la plataforma usa por defecto */
  free: boolean;
  /** El proveedor puede usar lo que se le envía para mejorar sus productos */
  mayUseData: boolean;
  models: string[];
}

export interface ChainStepView {
  /** Vacío mientras la cuenta usa la cadena por defecto (aún no guardó la suya) */
  id: string | null;
  position: number;
  provider: Provider;
  model: string;
  hasOwnKey: boolean;
  /** ••••abcd; la llave completa nunca llega al navegador */
  keyMask: string | null;
  free: boolean;
  mayUseData: boolean;
}

/** Quién usa la cadena: la IA que habla con el cliente o la que trabaja por dentro. */
export type AiRole = "ATENCION" | "INTERNO";

export interface ProvidersView {
  role: AiRole;
  /** Solo el trabajo interno: sin cadena propia usa la de atención al cliente (la lista viene vacía). */
  usesAttentionChain: boolean;
  isDefault: boolean;
  usingTestAi: boolean;
  noAiAvailable: boolean;
  chain: ChainStepView[];
  catalog: ProviderCatalogEntry[];
}

/** apiKey omitida = conserva la llave del paso; null = la borra (usa la de la plataforma); texto = la reemplaza. */
export interface ChainStepInput {
  id?: string;
  provider: Provider;
  model: string;
  apiKey?: string | null;
}

export interface ProviderTestResult {
  ok: boolean;
  ms: number;
  error?: string;
}

export interface AgentConfig {
  accountId: string;
  enabled: boolean;
  autoReply: boolean;
  /** La IA propone la respuesta y una persona la envía, la corrige o la descarta. */
  trainingMode: boolean;
  name: string;
  instructions: string;
  tone: string | null;
  knowledgeBase: string;
  qualificationCriteria: { key: string; question: string }[];
  replyDelaySeconds: number;
  monthlyBudgetUsd: number | null;
  monthSpendUsd: number;
  providers: Record<Provider, string[]>;
}

export type AgentConfigUpdate = Partial<Omit<AgentConfig, "accountId" | "monthSpendUsd" | "providers">>;

export interface PreviewResult {
  reply: string;
  handoff: boolean;
  handoffReason: string | null;
  tags: string[];
  qualification: { key: string; answer: string; quote: string }[];
  score: number;
  summary: string;
  model: string;
  isFallback: boolean;
  costUsd: number;
}

export interface UsageReport {
  totals: { costUsd: number; calls: number; inputTokens: number; outputTokens: number; cachedTokens: number; fallbackCalls: number; failedCalls: number };
  byModel: { provider: string; model: string; costUsd: number; calls: number; inputTokens: number; outputTokens: number }[];
  byTask: { task: string; costUsd: number; calls: number }[];
  byAccount: { accountId: string; name: string; costUsd: number; calls: number }[];
  byConversation: { conversationId: string; accountId?: string; personName: string; costUsd: number; calls: number; tokens: number }[];
  daily: { day: string; costUsd: number; calls: number }[];
}

/** Cuánto de la IA incluida se usó hoy: llamadas contra el tope diario del plan, y el porcentaje que ya calculó el servidor. */
export interface DailyUse {
  callsToday: number;
  dailyCap: number;
  percent: number;
  /** La cuenta guardó llaves propias: usa «Mi propia IA» y Redzy no le pone tope. */
  ownKeys: boolean;
}

export interface Lesson {
  id: string;
  text: string;
  /** AUTO: la propuso la IA interna; CORRECTION: salió de un «Corregir» del equipo */
  origin: "AUTO" | "CORRECTION" | "QUESTION";
  status: "PENDING" | "ACTIVE" | "DISABLED" | "DISCARDED";
  createdAt: string;
  activatedAt: string | null;
}

export interface LessonsView {
  pending: Lesson[];
  active: Lesson[];
  disabled: Lesson[];
  capacity: { used: number; max: number; chars: number; maxChars: number };
}

/** Pregunta de un cliente que la IA no supo responder. */
export interface UnansweredQuestion {
  id: string;
  conversationId: string;
  question: string;
  status: "PENDING" | "ANSWERED" | "DISCARDED";
  answer: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface QuestionsView {
  pending: UnansweredQuestion[];
  resolved: UnansweredQuestion[];
  /** Largo máximo de la respuesta, para que quepa como lección. */
  maxAnswer: number;
}

export type LessonAction = "approve" | "discard" | "disable";

export interface AccuracyRate {
  resolved: number;
  hits: number;
  accuracy: number;
}

/** Acierto antes y después de la primera lección activa; un lado en null = todavía no hay datos suficientes. */
export interface Improvement {
  before: AccuracyRate | null;
  after: AccuracyRate | null;
  needed: number;
  activatedAt: string | null;
}

export interface TrainingStats {
  resolved: number;
  hits: number;
  accuracy: number | null;
  ready: boolean;
  windowSize: number;
  counts: Record<"PENDING" | "SENT_AS_IS" | "EDITED" | "UNUSED" | "SUPERSEDED", number>;
  /** Lo único de la configuración que ve cualquier cargo: si el entrenamiento y el agente están encendidos. */
  trainingMode: boolean;
  enabled: boolean;
  autoReply: boolean;
  improvement?: Improvement;
}

export const aiAgentService = {
  lessons: () => api.get<LessonsView>("/ai/lessons"),
  questions: () => api.get<QuestionsView>("/ai/questions"),
  answerQuestion: (id: string, answer: string) => api.post<{ id: string; lessonCreated: boolean }>(`/ai/questions/${id}/answer`, { answer }),
  discardQuestion: (id: string) => api.post<{ id: string }>(`/ai/questions/${id}/discard`, {}),
  proposeLessons: () => api.post<{ created: number }>("/ai/lessons/propose", {}),
  decideLesson: (id: string, action: LessonAction, text?: string) => api.patch<Lesson>(`/ai/lessons/${id}`, text === undefined ? { action } : { action, text }),
  training: () => api.get<TrainingStats>("/ai/training"),
  setTrainingMode: (enabled: boolean) => api.put<{ trainingMode: boolean; enabled: boolean; autoReply: boolean }>("/ai/training-mode", { enabled }),
  providers: (role: AiRole) => api.get<ProvidersView>(`/ai/providers?role=${role}`),
  saveProviders: (role: AiRole, chain: ChainStepInput[]) => api.put<ProvidersView>(`/ai/providers?role=${role}`, { chain }),
  testProvider: (body: { provider: Provider; model: string; apiKey?: string; stepId?: string }) => api.post<ProviderTestResult>("/ai/providers/test", body),
  config: () => api.get<AgentConfig>("/ai/config"),
  update: (data: AgentConfigUpdate) => api.put<AgentConfig>("/ai/config", data),
  preview: (message: string) => api.post<PreviewResult>("/ai/preview", { message }),
  usage: () => api.get<UsageReport>("/ai/usage"),
  dailyUse: () => api.get<DailyUse>("/ai/daily-use"),
};
