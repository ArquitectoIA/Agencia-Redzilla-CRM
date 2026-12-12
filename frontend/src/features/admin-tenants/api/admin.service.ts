import { api } from "@/lib/api/client";
import type { Branding } from "@/features/auth/types";
import type { UsageReport } from "@/features/ai-agent/api/ai-agent.service";

export interface AdminAgency {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  branding: Branding | null;
  accountCount: number;
  createdAt: string;
}

export interface AdminAccount {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  niche: string | null;
  plan: string;
  planVenceEl: string | null;
  planPeriodo: string;
  agency: { id: string; name: string };
  counts: { memberships: number; persons: number; conversations: number; channels: number };
  aiSpendMonthUsd: number;
  /** Cómo conecta WhatsApp la cuenta: API oficial y/o coexistencia (vacío si no tiene WhatsApp). */
  whatsappModes: ("API" | "COEXISTENCE")[];
  createdAt: string;
}

export interface ModelPrice {
  id: string;
  provider: string;
  model: string;
  inputPerMTok: string;
  outputPerMTok: string;
  cachedPerMTok: string;
  effectiveFrom: string;
}

export const adminService = {
  agencies: () => api.get<AdminAgency[]>("/admin/agencies", { noAccount: true }),
  createAgency: (data: { name: string; slug: string; branding?: Branding }) => api.post<AdminAgency>("/admin/agencies", data, { noAccount: true }),
  accounts: (agencyId?: string) => api.get<AdminAccount[]>("/admin/accounts", { query: { agencyId }, noAccount: true }),
  createAccount: (data: { agencyId: string; name: string; slug: string; niche?: string; ownerEmail: string; ownerName: string; ownerPassword?: string }) =>
    api.post<{ account: AdminAccount; invitationToken?: string }>("/admin/accounts", data, { noAccount: true }),
  setAccountStatus: (id: string, status: "ACTIVE" | "SUSPENDED") => api.patch(`/admin/accounts/${id}/status`, { status }, { noAccount: true }),
  setAccountPlan: (id: string, plan: string) => api.patch(`/admin/accounts/${id}/plan`, { plan }, { noAccount: true }),
  setAccountPlanPeriod: (id: string, periodo: string) => api.patch(`/admin/accounts/${id}/plan-periodo`, { periodo }, { noAccount: true }),
  setAccountPlanDue: (id: string, vence: string | null) => api.patch(`/admin/accounts/${id}/plan-vence`, { vence }, { noAccount: true }),
  usage: (q: { from?: string; accountId?: string }) => api.get<UsageReport>("/admin/ai/usage", { query: q, noAccount: true }),
  prices: () => api.get<ModelPrice[]>("/admin/ai/prices", { noAccount: true }),
  setPrice: (data: { provider: string; model: string; inputPerMTok: number; outputPerMTok: number; cachedPerMTok?: number }) => api.post<ModelPrice>("/admin/ai/prices", data, { noAccount: true }),
};
