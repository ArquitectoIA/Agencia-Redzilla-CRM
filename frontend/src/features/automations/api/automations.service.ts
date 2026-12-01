import { api } from "@/lib/api/client";
import type { Automation, AutomationTrigger, GraphEdge, GraphNode } from "../types";

export interface SaveAutomation {
  name: string;
  trigger: AutomationTrigger;
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  isActive?: boolean;
}

export const automationsService = {
  list: () => api.get<Automation[]>("/automations"),
  get: (id: string) => api.get<Automation>(`/automations/${id}`),
  create: (data: SaveAutomation) => api.post<Automation>("/automations", data),
  update: (id: string, data: Partial<SaveAutomation>) => api.patch<Automation>(`/automations/${id}`, data),
  remove: (id: string) => api.delete<void>(`/automations/${id}`),
};
