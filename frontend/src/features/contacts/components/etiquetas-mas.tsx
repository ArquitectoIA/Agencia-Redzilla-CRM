"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useContactMutations, useTags } from "../hooks/use-contacts";
import type { Person } from "../types";

/** El «+» al final de las etiquetas de la hoja de vida: marca o quita etiquetas sin salir del panel. */
export function EtiquetasMas({ person }: { person: Person }) {
  const m = useContactMutations(person.id);
  const { data: etiquetas } = useTags();
  const [filtro, setFiltro] = useState("");
  const tengo = new Set(person.tags.map((t) => t.tag.id));
  const visibles = (etiquetas ?? []).filter((t) => t.name.toLowerCase().includes(filtro.trim().toLowerCase()));

  return (
    <Popover
      label="Etiquetas"
      className="w-64"
      trigger={
        <button type="button" className="inline-flex size-6 items-center justify-center rounded-full border border-dashed border-border text-muted transition hover:border-brand/50 hover:text-brand" aria-label="Agregar etiqueta" title="Agregar etiqueta">
          <Plus className="size-3.5" />
        </button>
      }
    >
      <Input autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar etiqueta" aria-label="Buscar etiqueta" className="mb-2 h-8" />
      <ul className="max-h-60 space-y-0.5 overflow-y-auto" role="group" aria-label="Etiquetas">
        {visibles.length === 0 ? <li className="px-2 py-3 text-center text-[12.5px] text-muted">Sin resultados</li> : null}
        {visibles.map((t) => {
          const on = tengo.has(t.id);
          return (
            <li key={t.id}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => (on ? m.untag.mutate(t.id) : m.tag.mutate(t.id))} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-brand bg-brand text-white" : "border-border"}`}>{on ? <Check className="size-3" strokeWidth={3} /> : null}</span>
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} aria-hidden />
                <span className="truncate">{t.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}
