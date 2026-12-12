"use client";

import { useMemo } from "react";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { estadoDelPlan } from "../estado-del-plan";

/** Estado del plan de la cuenta activa y si hay que cerrarle el paso a la persona (suspendido; el administrador de la plataforma nunca queda bloqueado). */
export function useEstadoDelPlan() {
  const cuenta = useActiveAccount();
  const esPlataforma = useSession((s) => s.user?.isPlatformAdmin ?? false);
  const venceEl = cuenta?.planVenceEl ?? null;
  const plan = cuenta?.plan;
  return useMemo(() => {
    const r = estadoDelPlan(plan, venceEl);
    return { ...r, venceEl, bloqueada: r.estado === "suspendido" && !esPlataforma };
  }, [plan, venceEl, esPlataforma]);
}
