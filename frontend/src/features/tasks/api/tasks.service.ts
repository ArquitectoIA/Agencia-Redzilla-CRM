import { api } from "@/lib/api/client";
import type { Task, TaskBucket, CreateTaskInput, TaskCumplimiento } from "../types";

export const tasksService = {
  list: (q: { bucket?: TaskBucket; mine?: boolean; personId?: string; from?: string; to?: string }) => api.get<Task[]>("/tasks", { query: q }),
  counts: () => api.get<{ overdue: number; today: number; upcoming: number }>("/tasks/counts"),
  nextAction: (conversationId: string) => api.get<Task | null>(`/tasks/next-action/${conversationId}`),
  compliance: (from: string, to: string) => api.get<TaskCumplimiento[]>("/tasks/compliance", { query: { from, to } }),
  create: (input: CreateTaskInput) => api.post<Task>("/tasks", input),
  complete: (id: string, status: "DONE" | "DISMISSED" = "DONE") => api.post<Task>(`/tasks/${id}/complete`, { status }),
  update: (id: string, data: Partial<Pick<CreateTaskInput, "title" | "dueAt" | "assigneeId" | "kind" | "team" | "notes" | "priority" | "repeat">>) => api.patch<Task>(`/tasks/${id}`, data),
};
