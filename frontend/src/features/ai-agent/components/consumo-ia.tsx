"use client";

import { Sparkles, Wallet } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useDailyUse } from "../hooks/use-ai-agent";

/**
 * Cuánto lleva gastado la cuenta de su IA, en palabras simples: con «IA incluida», el porcentaje del día contra el tope de su
 * plan (lo calcula el servidor con llamadas, nunca con dólares); con «Mi propia IA», que Redzy no pone tope.
 */
export function ConsumoIa({ className }: { className?: string }) {
  const { data: dia } = useDailyUse();
  if (!dia) return <Skeleton className="h-24 rounded-2xl" />;
  const { percent, ownKeys: propia } = dia;
  const alto = percent >= 80;
  return (
    <Card data-testid="consumo-ia" className={cn("space-y-3 p-5", className)}>
      {propia ? (
        <>
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <Wallet className="size-4 text-muted" aria-hidden /> Estás usando tu propia IA
          </p>
          <p data-testid="consumo-sin-tope" className="text-sm">Sin tope de Redzy: tus llaves responden hasta donde lo permita cada proveedor.</p>
          {dia.callsToday > 0 ? (
            <p data-testid="consumo-respaldo" className="text-[13px] text-muted">
              Hoy la IA incluida respondió {dia.callsToday} {dia.callsToday === 1 ? "vez" : "veces"} de respaldo ({percent} % de lo que trae tu plan por día).
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <Sparkles className="size-4 text-brand" aria-hidden /> IA incluida en tu plan
          </p>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span data-testid="consumo-porcentaje-texto">Usaste {percent} % de tu IA de hoy</span>
            <span className="font-semibold tabular">{percent} %</span>
          </div>
          <div role="progressbar" aria-label="Uso de la IA de hoy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div data-testid="consumo-barra" className={cn("h-full rounded-full transition-all", alto ? "bg-warning" : "bg-brand")} style={{ width: `${percent}%` }} />
          </div>
          <p className="text-[13px] text-muted">
            {percent >= 100
              ? "Llegaste al tope de hoy: los chats pasan a una persona hasta mañana. Conecta tu propia IA para no depender del tope."
              : "Se renueva cada día. Al llegar al 100 % los chats pasan a una persona; para no depender del tope, conecta tu propia IA."}
          </p>
        </>
      )}
    </Card>
  );
}
