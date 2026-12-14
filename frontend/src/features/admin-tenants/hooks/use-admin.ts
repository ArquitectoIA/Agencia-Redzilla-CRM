"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { refreshSession } from "@/lib/api/client";
import { adminService } from "../api/admin.service";

export function useAgencies() {
  return useQuery({ queryKey: ["admin", "agencies"], queryFn: adminService.agencies });
}

export function useAdminAccounts(agencyId?: string) {
  return useQuery({ queryKey: ["admin", "accounts", agencyId], queryFn: () => adminService.accounts(agencyId) });
}

export function usePlatformUsage(q: { from?: string; accountId?: string }) {
  return useQuery({ queryKey: ["admin", "usage", q], queryFn: () => adminService.usage(q) });
}

export function useModelPrices() {
  return useQuery({ queryKey: ["admin", "prices"], queryFn: adminService.prices });
}

export function usePlatformKeys() {
  return useQuery({ queryKey: ["admin", "platform-keys"], queryFn: adminService.platformKeys });
}

export function usePlanCaps() {
  return useQuery({ queryKey: ["admin", "plan-caps"], queryFn: adminService.planCaps });
}

export function usePlatformAiAccounts() {
  return useQuery({ queryKey: ["admin", "platform-ai-accounts"], queryFn: adminService.platformAccounts });
}

export function useAdminMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });
  return {
    createAgency: useMutation({
      mutationFn: adminService.createAgency,
      onSuccess: () => {
        refresh();
        toast.success("Agencia creada");
      },
      onError: (e) => toast.error(e.message),
    }),
    createAccount: useMutation({
      mutationFn: adminService.createAccount,
      onSuccess: async () => {
        refresh();
        await refreshSession();
        toast.success("Empresa creada con su embudo, etiquetas y agente por defecto");
      },
      onError: (e) => toast.error(e.message),
    }),
    setStatus: useMutation({
      mutationFn: (v: { id: string; status: "ACTIVE" | "SUSPENDED" }) => adminService.setAccountStatus(v.id, v.status),
      onSuccess: (_d, v) => {
        refresh();
        toast.success(v.status === "SUSPENDED" ? "Empresa suspendida" : "Empresa reactivada");
      },
    }),
    setPlan: useMutation({
      mutationFn: (v: { id: string; plan: string }) => adminService.setAccountPlan(v.id, v.plan),
      onSuccess: async () => {
        refresh();
        // El menú lateral lee el plan de la sesión: se recarga para que se vea el cambio.
        await refreshSession();
        toast.success("Plan actualizado");
      },
      onError: (e) => toast.error(e.message),
    }),
    setPlanPeriod: useMutation({
      mutationFn: (v: { id: string; periodo: string }) => adminService.setAccountPlanPeriod(v.id, v.periodo),
      onSuccess: async () => {
        refresh();
        await refreshSession();
        toast.success("Periodo de renovación actualizado");
      },
      onError: (e) => toast.error(e.message),
    }),
    setPlanDue: useMutation({
      mutationFn: (v: { id: string; vence: string | null }) => adminService.setAccountPlanDue(v.id, v.vence),
      onSuccess: async () => {
        refresh();
        await refreshSession();
        toast.success("Fecha de corte actualizada");
      },
      onError: (e) => toast.error(e.message),
    }),
    setPrice: useMutation({
      mutationFn: adminService.setPrice,
      onSuccess: () => {
        refresh();
        toast.success("Precio registrado con fecha de vigencia");
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}
