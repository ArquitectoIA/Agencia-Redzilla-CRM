import { api } from "@/lib/api/client";
import type { AuthResponse, SessionUser } from "../types";

export const authService = {
  login: (email: string, password: string) => api.post<AuthResponse>("/auth/login", { email, password }, { noAccount: true }),
  logout: () => api.post<void>("/auth/logout", {}, { noAccount: true }),
  me: () => api.get<SessionUser>("/auth/me", { noAccount: true }),
  acceptInvitation: (token: string, name: string, password: string) =>
    api.post<AuthResponse>("/auth/invitations/accept", { token, name, password }, { noAccount: true }),
};
