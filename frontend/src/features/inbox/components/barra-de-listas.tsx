"use client";

import { Tag } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConteoPorEtiqueta } from "../hooks/use-inbox";

/**
 * Las etiquetas como listas: una franja de botones bajo las vistas, cada una con cuántos chats tiene. Tocar una filtra la
 * Bandeja (es el mismo filtro «etiqueta» de siempre, que queda en la dirección); tocarla otra vez, o «Todas», lo quita.
 * Sin etiquetas en el catálogo no se muestra nada.
 */
export function BarraDeListas({ etiquetas, activa, onElegir }: { etiquetas: { id: string; name: string; color: string }[] | undefined; activa?: string; onElegir: (id: string | undefined) => void }) {
  const { data: conteo } = useConteoPorEtiqueta();
  if (!etiquetas?.length) return null;
  const boton = "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium transition";
  return (
    <div role="group" aria-label="Listas" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
      <button type="button" aria-pressed={!activa} onClick={() => onElegir(undefined)} className={cn(boton, !activa ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground")}>
        <Tag className="size-3.5" /> Todas
      </button>
      {etiquetas.map((t) => {
        const elegida = activa === t.id;
        const cantidad = conteo?.[t.id];
        return (
          <button
            key={t.id}
            type="button"
            aria-pressed={elegida}
            onClick={() => onElegir(elegida ? undefined : t.id)}
            className={cn(boton, elegida ? "border-transparent text-white" : "border-border hover:bg-surface-2")}
            style={elegida ? { background: t.color } : undefined}
          >
            <span className="size-2 shrink-0 rounded-full" style={{ background: elegida ? "#fff" : t.color }} />
            <span className="max-w-32 truncate">{t.name}</span>
            {cantidad ? <span className={cn("tabular text-[11px]", elegida ? "text-white/85" : "text-muted")}>{cantidad}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
