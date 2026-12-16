import { api } from "@/lib/api/client";
import type { AccountRole } from "@/features/auth/types";
import type { Presence, Member } from "../types";

export const teamService = {
  list: () => api.get<{ members: Member[]; invitations: { id: string; email: string; role: AccountRole; expiresAt: string }[] }>("/members"),
  invite: (email: string, role: AccountRole) => api.post<{ inviteUrl: string | null; sentTo: string | null }>("/members/invite", { email, role }),
  update: (id: string, data: { role?: AccountRole; isActive?: boolean; canManageTemplates?: boolean; canSendBroadcasts?: boolean }) => api.patch(`/members/${id}`, data),
  setPresence: (presence: Presence) => api.patch<{ presence: Presence }>("/members/me/presence", { presence }),
};
