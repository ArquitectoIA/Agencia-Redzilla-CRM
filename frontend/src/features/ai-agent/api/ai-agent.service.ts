import { api } from "@/lib/api/client";

export type Provider = "anthropic" | "openai" | "gemini" | "openrouter" | "mock";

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
  primaryProvider: Provider;
  primaryModel: string;
  fallbackProvider: Provider;
  fallbackModel: string;
  /** Enmascaradas (••••abcd) o null = llave de la plataforma */
  primaryApiKey: string | null;
  fallbackApiKey: string | null;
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
}

export const aiAgentService = {
  training: () => api.get<TrainingStats>("/ai/training"),
  setTrainingMode: (enabled: boolean) => api.put<{ trainingMode: boolean; enabled: boolean; autoReply: boolean }>("/ai/training-mode", { enabled }),
  config: () => api.get<AgentConfig>("/ai/config"),
  update: (data: AgentConfigUpdate) => api.put<AgentConfig>("/ai/config", data),
  preview: (message: string) => api.post<PreviewResult>("/ai/preview", { message }),
  usage: () => api.get<UsageReport>("/ai/usage"),
};
