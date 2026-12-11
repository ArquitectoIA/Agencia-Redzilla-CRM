import { api } from "@/lib/api/client";
import type { Board, BoardQuery, ContactoDisponible, MoveInput, Opportunity, Pipeline } from "../types";

export const pipelineService = {
  pipelines: () => api.get<Pipeline[]>("/pipeline"),
  board: (q: BoardQuery) => api.get<Board>("/pipeline/board", { query: q as Record<string, string | boolean | undefined> }),
  list: (q: { pipelineId?: string; status?: "open" | "won" | "lost" | "all"; ownerId?: string }) => api.get<Opportunity[]>("/pipeline/opportunities", { query: q }),
  lostReasons: () => api.get<{ id: string; label: string }[]>("/pipeline/lost-reasons"),
  create: (input: { personId: string; title: string; value?: number; pipelineId?: string; conversationId?: string }) => api.post<Opportunity>("/pipeline/opportunities", input),
  move: (id: string, input: MoveInput) => api.patch<Opportunity>(`/pipeline/opportunities/${id}/stage`, input),
  update: (id: string, data: { title?: string; value?: number; ownerId?: string | null }) => api.patch<Opportunity>(`/pipeline/opportunities/${id}`, data),
  createPipeline: (data: { name: string; channelId?: string | null; kind?: "SALES" | "FREE" }) => api.post<Pipeline[]>("/pipeline", data),
  updatePipeline: (id: string, data: { name?: string; channelId?: string | null }) => api.patch<Pipeline[]>(`/pipeline/${id}`, data),
  reorderPipelines: (ids: string[]) => api.put<Pipeline[]>("/pipeline/order", { ids }),
  removeOpportunity: (id: string) => api.delete<{ ok: true }>(`/pipeline/opportunities/${id}`),
  availableContacts: (pipelineId: string, search: string) => api.get<ContactoDisponible[]>(`/pipeline/${pipelineId}/available-contacts`, { query: { search: search || undefined } }),
  addContacts: (pipelineId: string, personIds: string[], stageId?: string) => api.post<{ added: number; skipped: number; sinLinea?: number }>(`/pipeline/${pipelineId}/contacts`, { personIds, stageId }),
  addStage: (pipelineId: string, name: string, probability?: number, kind?: "OPEN" | "WON" | "LOST" | "FREE", color?: string) => api.post<Pipeline[]>(`/pipeline/${pipelineId}/stages`, { name, probability, kind, color }),
  renameStage: (stageId: string, cambios: { name?: string; color?: string; probability?: number }) => api.patch<Pipeline[]>(`/pipeline/stages/${stageId}`, cambios),
  moveMany: (opportunityIds: string[], toStageId: string) => api.post<{ moved: number }>("/pipeline/opportunities/bulk-move", { opportunityIds, toStageId }),
  reorderStages: (pipelineId: string, ids: string[]) => api.put<Pipeline[]>(`/pipeline/${pipelineId}/stages/order`, { ids }),
  moveAllFromStage: (stageId: string, toStageId: string, opportunityIds?: string[]) => api.post<{ moved: number }>(`/pipeline/stages/${stageId}/move-all`, { toStageId, opportunityIds }),
  deleteStage: (stageId: string, moveTo?: string) => api.delete<Pipeline[]>(`/pipeline/stages/${stageId}`, { query: { moveTo } }),
  deletePipeline: (id: string) => api.delete<Pipeline[]>(`/pipeline/${id}`),
  saveStages: (pipelineId: string, stages: { id?: string; name: string; probability: number; staleDays: number; isQualified?: boolean; color?: string | null }[]) =>
    api.put<Pipeline[]>(`/pipeline/${pipelineId}/stages`, { stages }),
};
