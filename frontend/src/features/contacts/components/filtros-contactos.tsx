"use client";

import { useState } from "react";
import { Check, ChevronDown, Search, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Avatar, Input, Segmented } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useMembers } from "@/features/team";
import { EMPTY_FILTERS, NONE, SOURCE_LABEL, SOURCE_ORDER, STATUS_COLOR, STATUS_LABEL, STATUS_ORDER, countActiveFilters, type ContactFilters, type PersonSource, type PersonStatus } from "../types";
import { FiltroFecha } from "./filtro-fecha";
import { MultiFiltro } from "./multi-filtro";
import { OrigenIcono } from "./origen-icono";

/**
 * Barra de filtros sobre la página: búsqueda a la izquierda; etiquetas, estado, origen y asignado a la
 * derecha. «Limpiar» quita todo de una vez. Quien es asesor solo ve lo suyo, así que no se le ofrece filtrar por asignado.
 */
export function FiltrosContactos({ filtros, onChange, etiquetas, puedeFiltrarResponsable }: { filtros: ContactFilters; onChange: (f: ContactFilters) => void; etiquetas: { id: string; name: string; color: string }[]; puedeFiltrarResponsable: boolean }) {
  const { data } = useMembers();
  const equipo = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const activos = countActiveFilters(filtros);
  const set = <K extends keyof ContactFilters>(k: K, v: ContactFilters[K]) => onChange({ ...filtros, [k]: v });

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative w-full max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={filtros.search} onChange={(e) => set("search", e.target.value)} placeholder="Buscar por nombre, teléfono o @id" aria-label="Buscar contactos" className="pl-9" />
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <MultiFiltro
         
          titulo="Etiquetas"
          buscable
          opciones={etiquetas.map((t) => ({ value: t.id, label: t.name, color: t.color }))}
          elegidas={filtros.tagIds}
          onChange={(v) => set("tagIds", v)}
          pie={
            filtros.tagIds.length > 1 ? (
              <Segmented<"any" | "all"> label="Cómo combinar las etiquetas" value={filtros.tagMode} onChange={(v) => set("tagMode", v)} options={[{ value: "any", label: "Cualquiera" }, { value: "all", label: "Todas" }]} />
            ) : null
          }
        />
        <MultiFiltro titulo="Embudo" opciones={STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s], color: STATUS_COLOR[s] }))} elegidas={filtros.statuses} onChange={(v) => set("statuses", v as PersonStatus[])} />
        <MultiFiltro
         
          titulo="Origen"
          opciones={[...SOURCE_ORDER.map((s) => ({ value: s, label: SOURCE_LABEL[s], icono: <OrigenIcono source={s} size={20} /> })), { value: NONE, label: "Sin origen" }]}
          elegidas={filtros.sources}
          onChange={(v) => set("sources", v as (PersonSource | typeof NONE)[])}
        />
        <FiltroFecha valor={{ dateField: filtros.dateField, from: filtros.from, to: filtros.to }} onChange={(r) => onChange({ ...filtros, ...r })} />
        <button
          type="button"
          aria-pressed={filtros.followUp}
          onClick={() => set("followUp", !filtros.followUp)}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm transition", filtros.followUp ? "border-amber-400/60 bg-amber-400/10 text-amber-700 hover:bg-amber-400/15" : "border-border bg-surface text-muted hover:bg-surface-2")}
        >
          <Star className={cn("size-4", filtros.followUp && "fill-amber-400 text-amber-500")} aria-hidden /> Seguimiento
        </button>
        {puedeFiltrarResponsable ? (
          <FiltroAsignado valor={filtros.ownerId} onChange={(v) => set("ownerId", v)} equipo={equipo} />
        ) : null}
        {activos > 0 || filtros.search ? (
          <Button variant="ghost" size="sm" onClick={() => onChange(EMPTY_FILTERS)}>
            <X /> Limpiar
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** «Asignado»: se ve igual que los otros filtros, pero se elige una sola persona (o «Sin asignar»). */
function FiltroAsignado({ valor, onChange, equipo }: { valor: string; onChange: (v: string) => void; equipo: { userId: string; name: string; avatarUrl: string | null }[] }) {
  const [abierto, setAbierto] = useState(false);
  const elegir = (v: string) => {
    onChange(v);
    setAbierto(false);
  };
  const opcion = (v: string, etiqueta: string, avatar?: { name: string; src: string | null }) => (
    <li key={v || "todos"}>
      <button type="button" role="radio" aria-checked={valor === v} onClick={() => elegir(v)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
        {avatar ? <Avatar name={avatar.name} src={avatar.src} size={22} /> : <span className="size-[22px] shrink-0" aria-hidden />}
        <span className="flex-1 truncate">{etiqueta}</span>
        {valor === v ? <Check className="size-4 text-brand" aria-hidden /> : null}
      </button>
    </li>
  );
  return (
    <Popover
      open={abierto}
      onOpenChange={setAbierto}
      label="Asignado"
      className="w-64"
      trigger={
        <button type="button" className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm transition", valor ? "border-brand/40 bg-brand/5 text-foreground hover:bg-surface-2" : "border-border bg-surface text-muted hover:bg-surface-2")}>
          Asignado
          {valor ? <span className="rounded-md bg-brand px-1.5 text-[11px] font-semibold text-brand-foreground tabular">1</span> : null}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
      }
    >
      <ul role="radiogroup" aria-label="Asignado" className="max-h-64 space-y-0.5 overflow-y-auto">
        {opcion("", "Todos")}
        {opcion(NONE, "Sin asignar")}
        {equipo.map((m) => opcion(m.userId, m.name, { name: m.name, src: m.avatarUrl }))}
      </ul>
    </Popover>
  );
}
