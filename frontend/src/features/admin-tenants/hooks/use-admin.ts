"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { refreshSession } from "@/lib/api/client";
import { adminService, type ConsultaAuditoria, type PlanDelCatalogo } from "../api/admin.service";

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

/** A6 · Precio y topes de cada plan. */
export function usePlanes() {
  return useQuery({ queryKey: ["admin", "plans"], queryFn: async () => (await adminService.plans()).items });
}

/** A6 · Pagos de Bold de una empresa; solo se piden cuando se abre su historial. */
export function useAccountPayments(accountId: string | null) {
  return useQuery({ queryKey: ["admin", "payments", accountId], queryFn: () => adminService.accountPayments(accountId!), enabled: !!accountId });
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
    savePlan: useMutation({
      mutationFn: (v: { plan: string; datos: Omit<PlanDelCatalogo, "plan"> }) => adminService.savePlan(v.plan, v.datos),
      onSuccess: (_d, v) => {
        refresh();
        toast.success(`Plan ${v.plan} guardado`);
      },
      onError: (e) => toast.error(e.message),
    }),
    suspend: useMutation({
      mutationFn: (v: { id: string; motivo: string }) => adminService.suspendAccount(v.id, v.motivo),
      onSuccess: () => {
        refresh();
        toast.success("Empresa suspendida");
      },
      onError: (e) => toast.error(e.message),
    }),
    extendTrial: useMutation({
      mutationFn: (v: { id: string; dias: number; motivo: string }) => adminService.extendTrial(v.id, v.dias, v.motivo),
      onSuccess: () => {
        refresh();
        toast.success("Prueba extendida");
      },
      onError: (e) => toast.error(e.message),
    }),
    activate: useMutation({
      mutationFn: (v: { id: string; hasta: string; motivo: string }) => adminService.activateAccount(v.id, v.hasta, v.motivo),
      onSuccess: () => {
        refresh();
        toast.success("Empresa activada");
      },
      onError: (e) => toast.error(e.message),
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

/** G3 · Lo que hizo el equipo de Redzy, de a páginas (se carga más al bajar). */
export function useAuditoriaDelEquipo(filtros: Omit<ConsultaAuditoria, "cursor">) {
  return useInfiniteQuery({
    queryKey: ["admin", "auditoria", filtros],
    queryFn: ({ pageParam }) => adminService.auditoria({ ...filtros, cursor: pageParam || undefined }),
    initialPageParam: "",
    getNextPageParam: (ultima) => ultima.siguiente ?? undefined,
  });
}

export function useFiltrosDeAuditoria() {
  return useQuery({ queryKey: ["admin", "auditoria", "filtros"], queryFn: adminService.filtrosDeAuditoria, staleTime: 60_000 });
}
