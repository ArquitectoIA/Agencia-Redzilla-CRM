"use client";

import { useState } from "react";
import Link from "next/link";
import { Hourglass, X } from "lucide-react";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { estadoDelPlan } from "../estado-del-plan";
import { esPlanDemo } from "../planes";

/** Qué día de la prueba va la cuenta: el día 4 le quedan 2 días y el día 5 le queda 1 (los mismos que cuenta la pastilla). */
export function avisoDeLaPrueba(plan: string | undefined, venceEl: string | null | undefined, ahora = Date.now()): { dia: 4 | 5; texto: string } | null {
  if (!esPlanDemo(plan)) return null;
  const { dias } = estadoDelPlan(plan, venceEl, ahora);
  if (dias === 2) return { dia: 4, texto: "Tu prueba termina en 2 días. Paga hoy y sigues sin perder nada." };
  if (dias === 1) return { dia: 5, texto: "Hoy es el último día de tu prueba. Paga para no quedarte sin acceso." };
  return null;
}

/**
 * A2 · Aviso dentro de la app el día 4 y el día 5 de la prueba. Se puede cerrar y no vuelve a salir ese mismo día;
 * al día siguiente sale el otro. El mismo aviso le llega al celular de todo el equipo por push (lo envía el servidor).
 */
export function AvisoDePrueba() {
  const cuenta = useActiveAccount();
  const aviso = avisoDeLaPrueba(cuenta?.plan, cuenta?.planVenceEl);
  const llave = aviso && cuenta ? `aviso-prueba:${cuenta.id}:${aviso.dia}` : null;
  const [cerrado, setCerrado] = useState<string | null>(null);
  const yaCerrado = (() => {
    if (!llave) return true;
    if (cerrado === llave) return true;
    try {
      return window.localStorage.getItem(llave) === "1";
    } catch {
      return false;
    }
  })();
  if (!aviso || !llave || yaCerrado) return null;
  function cerrar() {
    try {
      window.localStorage.setItem(llave!, "1");
    } catch {
      /* sin almacenamiento: se cierra solo hasta recargar */
    }
    setCerrado(llave);
  }
  return (
    <div role="status" data-testid="aviso-de-prueba" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-brand/30 bg-brand/10 px-4 py-2 text-[13px] text-foreground md:px-8">
      <Hourglass className="size-4 shrink-0 text-brand" aria-hidden />
      <p className="min-w-0 flex-1 basis-48">{aviso.texto}</p>
      <Link href="/suscripcion" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-semibold text-white md:min-h-9">
        Pagar ahora
      </Link>
      <button type="button" onClick={cerrar} aria-label="Cerrar aviso" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-foreground/5 md:size-9">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
