import type { AccountRole } from "@/features/auth/types";

export type Presence = "ONLINE" | "BUSY" | "OFFLINE";


export interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: AccountRole;
  presence: Presence;
  attentionScore: number;
  isActive: boolean;
  /** Puede crear, editar y borrar plantillas de WhatsApp (propietario y administrador siempre pueden). */
  canManageTemplates: boolean;
  /** Puede ver, crear y cancelar difusiones (propietario y administrador siempre pueden; el observador nunca). */
  canSendBroadcasts: boolean;
  lastSeenAt: string | null;
}


export const PRESENCE_LABEL: Record<Presence, string> = { ONLINE: "Conectado", BUSY: "Ocupado", OFFLINE: "Desconectado" };

export const PRESENCE_COLOR: Record<Presence, string> = { ONLINE: "#16a34a", BUSY: "#d97706", OFFLINE: "#a1a1aa" };
