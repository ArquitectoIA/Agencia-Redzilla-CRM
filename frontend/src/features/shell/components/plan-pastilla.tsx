"use client";

import Link from "next/link";
import { Clock, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEstadoDelPlan } from "../hooks/use-estado-del-plan";
import { ESTILO_DEL_PLAN, PALABRA_DEL_PLAN } from "./plan-estado";

export const ICONO_DEL_PLAN = { demo: Sparkles, activo: ShieldCheck, vence: Clock, suspendido: Lock } as const;

/**
 * Semáforo del plan: «Plan» y el estado en una palabra (Demo, Activo, Vence o Suspendido), con borde y sin fondo, del ancho de las demás filas del menú. Un clic lleva a Suscripción para pagar.
 * Con el menú contraído queda solo el ícono.
 */
export function PlanPastilla({ compacto = false, className }: { compacto?: boolean; className?: string }) {
  const { estado } = useEstadoDelPlan();
  const Icono = ICONO_DEL_PLAN[estado];
  return (
    <Link
      href="/suscripcion"
      title={`Suscripción: ${PALABRA_DEL_PLAN[estado]}`}
      aria-label={`Suscripción: ${PALABRA_DEL_PLAN[estado]}`}
      className={cn("flex h-10 w-full items-center justify-center gap-2 rounded-lg border-2 text-[13.5px] font-medium transition hover:bg-white/5", ESTILO_DEL_PLAN[estado], className)}
    >
      <Icono className="size-[18px] shrink-0" aria-hidden />
      {compacto ? null : `Plan ${PALABRA_DEL_PLAN[estado]}`}
    </Link>
  );
}
