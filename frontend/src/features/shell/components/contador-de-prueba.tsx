"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";
import { textoDelContador } from "../estado-del-plan";

/**
 * A2 · Pastilla «Te quedan N días» de la cuenta en prueba. Un toque lleva a Suscripción para pagar.
 * En celular mide 44 px de alto; en computador cabe en la barra de arriba. No sale si la cuenta ya paga un plan.
 */
export function ContadorDePrueba({ className }: { className?: string }) {
  const cuenta = useActiveAccount();
  const texto = textoDelContador(cuenta?.plan, cuenta?.planVenceEl);
  if (!texto) return null;
  return (
    <Link
      href="/suscripcion"
      data-testid="contador-de-prueba"
      aria-label={`${texto}. Ir a pagar`}
      className={cn("inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-brand px-3.5 text-[13px] font-semibold text-white transition hover:bg-brand/20 md:min-h-8", className)}
    >
      <Sparkles className="size-4 shrink-0 text-brand" aria-hidden />
      {texto}
    </Link>
  );
}

/** Encabezado del celular: una franja oscura con el nombre de la cuenta y, a la derecha, el contador de la prueba. Solo se pinta si hay algo que mostrar. */
export function EncabezadoMovil() {
  const cuenta = useActiveAccount();
  if (!textoDelContador(cuenta?.plan, cuenta?.planVenceEl)) return null;
  return (
    <header data-testid="encabezado-movil" className="flex min-h-14 shrink-0 items-center justify-between gap-3 bg-sidebar px-4 py-1.5 text-white md:hidden">
      <p className="min-w-0 flex-1 text-[13px] font-medium [overflow-wrap:anywhere]">{cuenta?.name}</p>
      <ContadorDePrueba className="shrink-0" />
    </header>
  );
}
