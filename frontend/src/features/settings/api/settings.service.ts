import { api } from "@/lib/api/client";
import type { Branding } from "@/features/auth/types";
import type { ChannelType } from "@/features/inbox/types";

/** B2 · Cómo va el traslado del historial de la app del teléfono (lo anota el servidor con los avisos de Meta). */
export interface HistorialDelTelefono {
  estado: "PEDIDO" | "EN_CURSO" | "LISTO" | "NO_COMPARTIDO" | "ERROR";
  progreso: number;
  /** Personas que el tope de contactos del plan dejó fuera. */
  omitidas: number;
}

export interface Channel {
  id: string;
  type: ChannelType;
  name: string;
  externalId: string;
  displayIdentifier: string | null;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  settings: { simulated?: boolean; mode?: "API" | "COEXISTENCE"; history?: HistorialDelTelefono };
  lastMessageAt: string | null;
  hasCredentials: boolean;
  hasServiceWindow: boolean;
  /** ID de la cuenta de mensajes de WhatsApp (antes, WABA). No es secreto. */
  wabaId?: string;
}

export type DiaDeLlamada = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";

/** Si el número recibe llamadas y en qué horario (horas en cuatro cifras, «0800»). Un tramo por día. */
export interface AjustesLlamada {
  activo: boolean;
  zonaHoraria: string;
  dias: { dia: DiaDeLlamada; abre: string; cierra: string }[];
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

/** B1 · Lo que hace falta para abrir el asistente de Meta. Todo es público; el secreto de la app no sale del servidor. */
export type ConfigGuiada = { disponible: false } | { disponible: true; appId: string; configId: string; graphVersion: string };

/** B1 · Lo que entrega el asistente de Meta: el código se cambia por el token en el servidor. */
export interface ConexionGuiada {
  code: string;
  wabaId: string;
  phoneNumberId?: string;
  coexistencia?: boolean;
}

/** B3 · El número limpio del canal y su enlace de chat; sin un número que sirva vienen en null. */
export interface DatosParaCompartir {
  numero: string | null;
  enlace: string | null;
}

/** B3 · Lo que da «Probar mi número»: el texto que hay que escribirle al número y el enlace que lo abre ya escrito. */
export interface PruebaIniciada {
  texto: string;
  numero: string;
  enlace: string;
  limiteSegundos: number;
}

/** E4 · Un número de la cuenta entre los que se elige para el botón de la web. */
export interface NumeroParaBoton {
  id: string;
  nombre: string;
  /** Solo cifras, con el código de país. */
  numero: string;
}

/** E4 · El enlace de chat con su mensaje y el código HTML listo para pegar en el sitio. */
export interface BotonWeb {
  numero: string;
  enlace: string;
  html: string;
}

export type EstadoDePrueba = { estado: "sin_prueba" | "esperando" | "recibida" | "vencida"; recibidaEn?: string };

export const settingsService = {
  account: () => api.get<AccountSettings>("/account"),
  updateAccount: (data: Partial<Omit<AccountSettings, "id" | "slug" | "monthlySalesGoal">> & { monthlySalesGoal?: number }) => api.patch<AccountSettings>("/account", data),
  channels: () => api.get<Channel[]>("/channels"),
  createChannel: (data: { type: ChannelType; name: string; externalId?: string; displayIdentifier?: string; accessToken?: string; wabaId?: string; simulated?: boolean }) =>
    api.post<Channel>("/channels", data),
  configGuiada: () => api.get<ConfigGuiada>("/channels/whatsapp/guiada"),
  conectarGuiada: (data: ConexionGuiada) => api.post<Channel>("/channels/whatsapp/guiada", data),
  updateChannel: (id: string, data: { name?: string; status?: "CONNECTED" | "DISCONNECTED"; accessToken?: string; wabaId?: string }) => api.patch<Channel>(`/channels/${id}`, data),
  compartirCanal: (id: string) => api.get<DatosParaCompartir>(`/channels/${id}/compartir`),
  numerosBotonWeb: () => api.get<NumeroParaBoton[]>("/channels/boton-web/numeros"),
  botonWeb: (id: string, mensaje: string) => api.get<BotonWeb>(`/channels/${id}/boton-web?mensaje=${encodeURIComponent(mensaje)}`),
  iniciarPrueba: (id: string) => api.post<PruebaIniciada>(`/channels/${id}/prueba-recepcion`),
  estadoDePrueba: (id: string) => api.get<EstadoDePrueba>(`/channels/${id}/prueba-recepcion`),
  callSettings: (id: string) => api.get<AjustesLlamada>(`/channels/${id}/llamadas`),
  saveCallSettings: (id: string, data: AjustesLlamada) => api.put<AjustesLlamada>(`/channels/${id}/llamadas`, data),
  createTag: (data: { name: string; color?: string; category?: string; system?: boolean }) => api.post<Tag>("/tags", data),
  updateTag: (id: string, data: { name?: string; color?: string }) => api.patch<Tag>(`/tags/${id}`, data),
  deleteTag: (id: string) => api.delete<void>(`/tags/${id}`),
  restoreTag: (id: string) => api.post<Tag>(`/tags/${id}/restaurar`),
};

/** Las cinco etiquetas del sistema de fábrica no se pueden borrar ni dejan de ser del sistema; las que crea la persona (clave «PROPIA_…») sí se borran. */
export const esDeFabrica = (t: { systemKey?: string | null }): boolean => !!t.systemKey && !t.systemKey.startsWith("PROPIA_");
