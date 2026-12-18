import { api } from "@/lib/api/client";
import type { AuthResponse, SessionUser } from "../types";

export const authService = {
  login: (email: string, password: string) => api.post<AuthResponse>("/auth/login", { email, password }, { noAccount: true }),
  logout: () => api.post<void>("/auth/logout", {}, { noAccount: true }),
  me: () => api.get<SessionUser>("/auth/me", { noAccount: true }),
  acceptInvitation: (token: string, name: string, password: string) =>
    api.post<AuthResponse>("/auth/invitations/accept", { token, name, password }, { noAccount: true }),
  register: (datos: { businessName: string; email: string; password: string }) => api.post<{ ok: true }>("/auth/register", datos, { noAccount: true }),
  verifyEmail: (token: string, password: string) => api.post<AuthResponse>("/auth/register/verify", { token, password }, { noAccount: true }),
  googlePending: (token: string) => api.post<{ name: string; email: string }>("/auth/google/pending", { token }, { noAccount: true }),
  googleComplete: (token: string, businessName: string) => api.post<AuthResponse>("/auth/google/complete", { token, businessName }, { noAccount: true }),
  facebookPending: (token: string) => api.post<{ name: string; email: string | null }>("/auth/facebook/pending", { token }, { noAccount: true }),
  facebookCode: (token: string, email: string, businessName: string) => api.post<{ ok: true }>("/auth/facebook/code", { token, email, businessName }, { noAccount: true }),
  facebookConfirm: (token: string, code: string) => api.post<AuthResponse>("/auth/facebook/confirm", { token, code }, { noAccount: true }),
  forgotPassword: (email: string) => api.post<{ ok: true }>("/auth/password/forgot", { email }, { noAccount: true }),
  resetPassword: (token: string, password: string) => api.post<AuthResponse>("/auth/password/reset", { token, password }, { noAccount: true }),
};
