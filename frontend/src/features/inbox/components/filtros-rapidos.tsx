"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InboxCounts, InboxView } from "../types";

const VISTAS: { vista: InboxView; texto: string }[] = [
  { vista: "all", texto: "Todas" },
  { vista: "unread", texto: "Sin leer" },
  { vista: "unanswered", texto: "Sin responder" },
  // Quien solo ve lo suyo (asesor) no tiene «Todas»: su punto de partida es «Mis chats».
  { vista: "mine", texto: "Mis chats" },
];

/**
 * Los filtros que más se usan, a un toque y siempre a la vista (como las pastillas de WhatsApp). El desplegable «Filtrando por»
 * sigue ahí para todo lo demás. Solo se muestran las vistas que esta persona puede ver.
 */
export function FiltrosRapidos({
  vista,
  permitidas,
  conteo,
  favoritos,
  hayListaActiva,
  onVista,
  onFavoritos,
}: {
  vista: InboxView;
  permitidas: readonly InboxView[];
  conteo: InboxCounts | undefined;
  favoritos: boolean;
  /** Hay etiquetas, asesores, etapas o canales elegidos: «Todas» no está activa aunque la vista sea «Todas». */
  hayListaActiva: boolean;
  onVista: (v: InboxView) => void;
  onFavoritos: () => void;
}) {
  const pastilla = (activa: boolean) =>
    cn(
      "inline-flex h-8 max-md:h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap transition",
      activa ? "border-brand bg-brand-soft text-brand" : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
    );
  return (
    <div role="group" aria-label="Filtros rápidos" data-testid="filtros-rapidos" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {VISTAS.filter((v) => permitidas.includes(v.vista) && (v.vista !== "mine" || !permitidas.includes("all"))).map(({ vista: v, texto }) => {
        const activa = v === "all" ? vista === "all" && !favoritos && !hayListaActiva : vista === v && !favoritos;
        const n = v !== "all" && conteo ? conteo[v] : 0;
        return (
          <button key={v} type="button" aria-pressed={activa} onClick={() => onVista(v)} className={pastilla(activa)}>
            {texto}
            {n > 0 ? <span className={cn("tabular text-[11px] font-bold", activa ? "text-brand" : "text-muted")}>{n}</span> : null}
          </button>
        );
      })}
      <button type="button" aria-pressed={favoritos} onClick={onFavoritos} className={pastilla(favoritos)}>
        <Star aria-hidden className="size-3.5" /> Favoritos
      </button>
    </div>
  );
}
