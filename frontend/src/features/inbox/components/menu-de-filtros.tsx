"use client";

import type { ReactNode } from "react";
import { Check, Smartphone, SlidersHorizontal, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Avatar } from "@/components/ui/primitives";
import type { Channel } from "@/features/settings/api/settings.service";
import type { Member } from "@/features/team/types";
import { cn } from "@/lib/utils";
import { ChannelIcon } from "./channel-icon";

interface Props {
  canales: Channel[];
  /** Quien puede ver a todo el equipo (un asesor solo ve lo suyo y no filtra por responsable). */
  miembros: Member[] | null;
  canalesElegidos: string[];
  responsablesElegidos: string[];
  onCanal: (id: string) => void;
  onResponsable: (id: string) => void;
  onQuitarCanales: () => void;
  onQuitarResponsables: () => void;
  onLimpiar: () => void;
}

/** Una opción con casilla grande y visible: se marcan varias a la vez. */
function Opcion({ marcada, onAlternar, children, etiqueta }: { marcada: boolean; onAlternar: () => void; children: ReactNode; etiqueta: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marcada}
      aria-label={etiqueta}
      onClick={onAlternar}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13.5px] transition focus-visible:outline-2",
        marcada ? "bg-brand/10 font-semibold" : "hover:bg-surface-2",
      )}
    >
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition", marcada ? "border-brand bg-brand text-white" : "border-foreground/40 bg-surface")}>
        {marcada ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
      </span>
      {children}
    </button>
  );
}

function Grupo({ titulo, icono, elegidos, onQuitar, children }: { titulo: string; icono: ReactNode; elegidos: number; onQuitar: () => void; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="space-y-1">
      <header className="flex items-center gap-1.5 px-1">
        <span className="text-muted [&_svg]:size-3.5">{icono}</span>
        <h3 className="text-[11px] font-bold tracking-wide text-muted uppercase">{titulo}</h3>
        {elegidos > 0 ? (
          <>
            <span className="rounded-full bg-brand px-1.5 text-[10.5px] leading-4 font-bold text-white">{elegidos}</span>
            <button type="button" onClick={onQuitar} className="ml-auto cursor-pointer text-[12px] font-semibold text-brand hover:underline">
              Quitar
            </button>
          </>
        ) : (
          <span className="ml-auto text-[11.5px] text-muted">Todos</span>
        )}
      </header>
      <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">{children}</div>
    </section>
  );
}

/**
 * Menú «Filtros» de la bandeja: canales y números, y responsables. En cada grupo se marcan varios a la vez
 * (pasa el chat que cumpla cualquiera de los marcados) y los dos grupos se cruzan entre sí.
 */
export function MenuDeFiltros({ canales, miembros, canalesElegidos, responsablesElegidos, onCanal, onResponsable, onQuitarCanales, onQuitarResponsables, onLimpiar }: Props) {
  const total = canalesElegidos.length + responsablesElegidos.length;
  const activos = (miembros ?? []).filter((m) => m.isActive);
  return (
    <Popover
      align="end"
      label="Filtros de la bandeja"
      className="w-[22rem] max-w-[calc(100vw-1.5rem)] space-y-3"
      trigger={
        <Button variant={total ? "subtle" : "secondary"} size="sm" aria-label="Filtros" className="relative gap-1.5 px-2.5">
          <SlidersHorizontal />
          Filtrar
          {total ? <span aria-hidden className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] leading-4 font-bold text-white">{total}</span> : null}
        </Button>
      }
    >
      <div className="flex items-center justify-between px-1">
        <p className="text-sm font-bold">Filtrar conversaciones</p>
        {total ? (
          <button type="button" onClick={onLimpiar} className="cursor-pointer text-[12.5px] font-semibold text-brand hover:underline">
            Limpiar filtros
          </button>
        ) : null}
      </div>

      <Grupo titulo="Canales y números" icono={<Smartphone />} elegidos={canalesElegidos.length} onQuitar={onQuitarCanales}>
        {canales.length === 0 ? <p className="px-2 py-1.5 text-[13px] text-muted">Todavía no hay canales conectados.</p> : null}
        {canales.map((c) => (
          <Opcion key={c.id} marcada={canalesElegidos.includes(c.id)} onAlternar={() => onCanal(c.id)} etiqueta={c.displayIdentifier ? `${c.name} ${c.displayIdentifier}` : c.name}>
            <ChannelIcon type={c.type} className="size-[18px] shrink-0" />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            {c.displayIdentifier ? <span className="shrink-0 text-[12px] font-normal text-muted">{c.displayIdentifier}</span> : null}
          </Opcion>
        ))}
      </Grupo>

      {miembros ? (
        <Grupo titulo="Asesores" icono={<Users />} elegidos={responsablesElegidos.length} onQuitar={onQuitarResponsables}>
          {activos.length === 0 ? <p className="px-2 py-1.5 text-[13px] text-muted">Todavía no hay asesores.</p> : null}
          {activos.map((m) => (
            <Opcion key={m.userId} marcada={responsablesElegidos.includes(m.userId)} onAlternar={() => onResponsable(m.userId)} etiqueta={m.name}>
              <Avatar name={m.name} src={m.avatarUrl} size={24} />
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
            </Opcion>
          ))}
        </Grupo>
      ) : null}
    </Popover>
  );
}
