"use client";

import { cn } from "@/lib/utils";
import { useContactStats } from "../hooks/use-contacts";
import { SOURCE_LABEL, type ContactFilters, type PersonSource } from "../types";
import { OrigenIcono } from "./origen-icono";
import { useRaya } from "./raya-pestana";

/** Cuál vista de estado está activa según los filtros: solo si el filtro de estado o de seguimiento es exactamente el suyo. */
export function pestanaActiva(f: Pick<ContactFilters, "statuses" | "followUp">): string {
  if (f.followUp && f.statuses.length === 0) return "seguimiento";
  if (!f.followUp && f.statuses.length === 1) return f.statuses[0];
  if (!f.followUp && f.statuses.length === 0) return "todos";
  return "";
}

/**
 * Pestañas de la lista: «Todos» y una por cada canal conectado (cada número de WhatsApp, Instagram, Messenger, la página web…), con su contador y si va por API o en
 * coexistencia. Cambian solo la canal; la búsqueda, los filtros y el estado elegido se mantienen.
 */
export function PestanasContactos({ filtros, onChange }: { filtros: ContactFilters; onChange: (f: ContactFilters) => void }) {
  // Las líneas y sus totales salen de toda la cuenta (sin elegir una), así las pestañas no cambian al moverse entre ellas.
  const { data } = useContactStats("");
  const { lista, raya } = useRaya();
  const lineas = data?.channels ?? [];
  // Mientras llegan las líneas se reserva el espacio, para que la lista no salte.
  if (!data) return <div className="h-[42px] border-b border-border" aria-hidden />;
  if (lineas.length === 0) return null;
  // Si la línea elegida ya no está conectada, se avisa en vez de dejar la lista vacía sin explicación.
  const desconectada = !!filtros.channelId && !lineas.some((l) => l.id === filtros.channelId);

  const pestana = (id: string, contenido: React.ReactNode, n: number | undefined) => {
    const on = filtros.channelId === id;
    return (
      <button
        key={id || "todos"}
        type="button"
        role="tab"
        aria-selected={on}
        onClick={() => onChange({ ...filtros, channelId: id })}
        className={cn("flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-[13.5px] font-medium transition-colors", on ? "text-foreground" : "text-muted hover:text-foreground")}
      >
        {contenido}
        {n !== undefined ? <span className={cn("inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11.5px] leading-none font-semibold tabular-nums", on ? "bg-brand text-white" : "border border-border bg-white text-zinc-700")}>{new Intl.NumberFormat("es-CO").format(n)}</span> : null}
      </button>
    );
  };

  return (
    <div ref={lista} role="tablist" aria-label="Ver contactos por línea" className="relative flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {pestana("", "Todos", data.total)}
      {lineas.map((l) =>
        pestana(
          l.id,
          <>
            {l.type in SOURCE_LABEL ? <OrigenIcono source={l.type as PersonSource} size={18} /> : null}
            <span>{l.displayIdentifier ?? l.name}</span>
            {l.mode ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase", l.mode === "API" ? "bg-emerald-500/12 text-emerald-600" : "bg-violet-500/12 text-violet-600")}>{l.mode === "API" ? "API" : "Coexistencia"}</span> : null}
          </>,
          l.total,
        ),
      )}
      {desconectada ? pestana(filtros.channelId, <span>Línea desconectada</span>, undefined) : null}
      {raya}
    </div>
  );
}
