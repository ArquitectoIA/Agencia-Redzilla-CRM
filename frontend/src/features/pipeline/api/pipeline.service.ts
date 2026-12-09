import { api } from "@/lib/api/client";
import type { Board, MoveInput, Opportunity, Pipeline } from "../types";

export const pipelineService = {
  pipelines: () => api.get<Pipeline[]>("/pipeline"),
  board: (q: { pipelineId?: string; ownerId?: string; search?: string }) => api.get<Board>("/pipeline/board", { query: q }),
  list: (q: { status?: "open" | "won" | "lost" | "all"; ownerId?: string }) => api.get<Opportunity[]>("/pipeline/opportunities", { query: q }),
  lostReasons: () => api.get<{ id: string; label: string }[]>("/pipeline/lost-reasons"),
  create: (input: { personId: string; title: string; value?: number; pipelineId?: string; conversationId?: string }) => api.post<Opportunity>("/pipeline/opportunities", input),
  move: (id: string, input: MoveInput) => api.patch<Opportunity>(`/pipeline/opportunities/${id}/stage`, input),
  update: (id: string, data: { title?: string; value?: number; ownerId?: string | null }) => api.patch<Opportunity>(`/pipeline/opportunities/${id}`, data),
  saveStages: (pipelineId: string, stages: { id?: string; name: string; probability: number; staleDays: number; isQualified?: boolean; color?: string | null }[]) =>
    api.put<Pipeline[]>(`/pipeline/${pipelineId}/stages`, { stages }),
};
