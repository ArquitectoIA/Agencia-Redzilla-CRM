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

export type KeySlot = "PRIMARY" | "BACKUP";

export interface PlatformKeySlot {
  slot: KeySlot;
  set: boolean;
  /** Solo el final de la llave (••••1234): la llave completa nunca sale del servidor. */
  masked: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  lastTestOk: boolean | null;
  lastTestAt: string | null;
}

export interface PlatformKeyProvider {
  provider: string;
  label: string;
  free: boolean;
  slots: PlatformKeySlot[];
  serverHasKey: boolean;
  source: "panel" | "servidor" | "ninguna";
}

export interface PlatformKeysOverview {
  providers: PlatformKeyProvider[];
  changes: { id: string; provider: string; slot: string; action: "SET" | "REMOVE" | "TEST"; ok: boolean | null; by: string | null; at: string }[];
}

export interface PlanCaps {
  defaultCap: number;
  plans: { plan: string; dailyCap: number | null; accounts: number }[];
}

export interface PlatformAiAccount {
  id: string;
  name: string;
  plan: string;
  status: "ACTIVE" | "SUSPENDED";
  internal: boolean;
  via: "ARRANQUE" | "PROPIA";
  callsToday: number;
  dailyCap: number;
}

const PLATAFORMA = "/admin/ai/platform";

export const adminService = {
  platformKeys: () => api.get<PlatformKeysOverview>(`${PLATAFORMA}/keys`, { noAccount: true }),
  setPlatformKey: (provider: string, slot: KeySlot, key: string) => api.put<{ masked: string }>(`${PLATAFORMA}/keys/${provider}/${slot}`, { key }, { noAccount: true }),
  removePlatformKey: (provider: string, slot: KeySlot) => api.delete(`${PLATAFORMA}/keys/${provider}/${slot}`, { noAccount: true }),
  testPlatformKey: (provider: string, slot: KeySlot) => api.post<{ ok: boolean; ms: number; error?: string }>(`${PLATAFORMA}/keys/${provider}/${slot}/test`, {}, { noAccount: true }),
  planCaps: () => api.get<PlanCaps>(`${PLATAFORMA}/plan-caps`, { noAccount: true }),
  setPlanCap: (plan: string, dailyCap: number) => api.put(`${PLATAFORMA}/plan-caps/${encodeURIComponent(plan)}`, { dailyCap }, { noAccount: true }),
  platformAccounts: () => api.get<PlatformAiAccount[]>(`${PLATAFORMA}/accounts`, { noAccount: true }),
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
