"use client";

import { useEffect, useMemo, useState } from "react";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { estadoDelPlan } from "../estado-del-plan";

/** Cada cuánto se vuelve a mirar la hora: con la pestaña abierta, el bloqueo llega solo al vencer el plan. */
const REVISAR_CADA_MS = 30_000;

/**
 * Estado del plan de la cuenta activa y si hay que cerrarle el paso a la persona (bloqueada por falta de pago, A4).
 * Bloquea cuando la fecha llegó según este aparato o cuando el servidor ya lo dijo (`CUENTA_BLOQUEADA`), lo que ocurra primero;
 * el administrador de la plataforma nunca queda bloqueado.
 */
export function useEstadoDelPlan() {
  const cuenta = useActiveAccount();
  const esPlataforma = useSession((s) => s.user?.isPlatformAdmin ?? false);
  const bloqueoDelServidor = useSession((s) => s.bloqueoDelServidor);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), REVISAR_CADA_MS);
    return () => clearInterval(t);
  }, []);
  const venceEl = cuenta?.planVenceEl ?? null;
  const plan = cuenta?.plan;
  const cuentaId = cuenta?.id;
  return useMemo(() => {
    const r = estadoDelPlan(plan, venceEl, ahora);
    // El aviso del servidor vale solo para esta cuenta y esta fecha: al pagar, la fecha cambia y se levanta sola.
    const dichoPorElServidor = !!bloqueoDelServidor && bloqueoDelServidor.cuentaId === cuentaId && bloqueoDelServidor.planVenceEl === venceEl;
    const bloqueada = (r.estado === "suspendido" || dichoPorElServidor) && !esPlataforma;
    return { ...r, estado: dichoPorElServidor ? ("suspendido" as const) : r.estado, venceEl, bloqueada };
  }, [plan, venceEl, esPlataforma, ahora, bloqueoDelServidor, cuentaId]);
}
