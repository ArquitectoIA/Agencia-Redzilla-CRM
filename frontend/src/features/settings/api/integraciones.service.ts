import { api } from "@/lib/api/client";

/** Permisos que se le pueden dar a una llave, con su nombre en lenguaje claro. Deben coincidir con API_KEY_SCOPES del servidor. */
export const PERMISOS_LLAVE = [
  { value: "people:read", label: "Ver contactos", hint: "Leer la ficha y los datos de tus contactos" },
  { value: "people:write", label: "Crear y editar contactos", hint: "Añadir contactos nuevos y cambiar sus datos" },
  { value: "tags:read", label: "Ver etiquetas", hint: "Leer las etiquetas de la cuenta" },
  { value: "opportunities:read", label: "Ver oportunidades", hint: "Leer las ventas del embudo" },
  { value: "conversations:read", label: "Ver conversaciones", hint: "Leer los chats y sus mensajes" },
] as const;

export interface LlaveApi {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
}

/** Al crear, la llave completa llega una sola vez en `key`. */
export type LlaveCreada = LlaveApi & { key: string };

export interface EventoWebhook {
  type: string;
  label: string;
  description: string;
}

export interface Webhook {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  isActive: boolean;
  failing: boolean;
  failingSince: string | null;
  consecutiveFailures: number;
  createdAt: string;
  lastDelivery: { success: boolean; statusCode: number | null; at: string } | null;
}

/** Al crear, el secreto de firma llega una sola vez en `secret`. */
export type WebhookCreado = Webhook & { secret: string };

export interface Entrega {
  id: string;
  eventType: string;
  isTest: boolean;
  success: boolean;
  statusCode: number | null;
  error: string | null;
  durationMs: number;
  createdAt: string;
}

export interface ResultadoPrueba {
  ok: boolean;
  statusCode: number | null;
  error: string | null;
  durationMs: number;
}

export const integracionesService = {
  llaves: () => api.get<LlaveApi[]>("/api-keys"),
  crearLlave: (data: { name: string; scopes: string[] }) => api.post<LlaveCreada>("/api-keys", data),
  revocarLlave: (id: string) => api.delete<LlaveApi>(`/api-keys/${id}`),
  eventos: () => api.get<EventoWebhook[]>("/webhook-endpoints/events"),
  webhooks: () => api.get<Webhook[]>("/webhook-endpoints"),
  crearWebhook: (data: { url: string; events: string[]; description?: string }) => api.post<WebhookCreado>("/webhook-endpoints", data),
  cambiarWebhook: (id: string, data: { isActive?: boolean; events?: string[]; url?: string; description?: string | null }) => api.patch<Webhook>(`/webhook-endpoints/${id}`, data),
  borrarWebhook: (id: string) => api.delete<void>(`/webhook-endpoints/${id}`),
  probarWebhook: (id: string) => api.post<ResultadoPrueba>(`/webhook-endpoints/${id}/test`),
  entregas: (id: string) => api.get<{ data: Entrega[]; nextCursor: string | null }>(`/webhook-endpoints/${id}/deliveries`, { query: { take: 30 } }),
};
