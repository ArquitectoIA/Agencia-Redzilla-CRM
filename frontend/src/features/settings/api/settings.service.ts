import { api } from "@/lib/api/client";
import type { Branding } from "@/features/auth/types";
import type { ChannelType } from "@/features/inbox/types";

export interface Channel {
  id: string;
  type: ChannelType;
  name: string;
  externalId: string;
  displayIdentifier: string | null;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  settings: { simulated?: boolean };
  lastMessageAt: string | null;
  hasCredentials: boolean;
  hasServiceWindow: boolean;
  /** ID de la cuenta de mensajes de WhatsApp (antes, WABA). No es secreto. */
  wabaId?: string;
}

export interface AccountSettings {
  id: string;
  name: string;
  slug: string;
  branding: Branding | null;
  timezone: string;
  currency: string;
  saleLabel: string;
  niche: string | null;
  monthlySalesGoal: string | null;
  /** Interruptor de todos los tiempos de respuesta. */
  slaEnabled: boolean;
  slaNewLeadMinutes: number;
  slaOngoingMinutes: number;
  slaResolutionHours: number | null;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  category: string | null;
  /** Etiqueta «del sistema» (la pone la IA; se renombra y recolorea, no se borra). Nula en las del equipo. */
  systemKey?: string | null;
}

export const settingsService = {
  account: () => api.get<AccountSettings>("/account"),
  updateAccount: (data: Partial<Omit<AccountSettings, "id" | "slug" | "monthlySalesGoal">> & { monthlySalesGoal?: number }) => api.patch<AccountSettings>("/account", data),
  channels: () => api.get<Channel[]>("/channels"),
  createChannel: (data: { type: ChannelType; name: string; externalId?: string; displayIdentifier?: string; accessToken?: string; wabaId?: string; simulated?: boolean }) =>
    api.post<Channel>("/channels", data),
  updateChannel: (id: string, data: { name?: string; status?: "CONNECTED" | "DISCONNECTED"; accessToken?: string; wabaId?: string }) => api.patch<Channel>(`/channels/${id}`, data),
  createTag: (data: { name: string; color?: string; category?: string }) => api.post<Tag>("/tags", data),
  updateTag: (id: string, data: { name?: string; color?: string }) => api.patch<Tag>(`/tags/${id}`, data),
  deleteTag: (id: string) => api.delete<void>(`/tags/${id}`),
  restoreTag: (id: string) => api.post<Tag>(`/tags/${id}/restaurar`),
};
