"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Input, TagChip } from "@/components/ui/primitives";
import { useListaActions } from "../hooks/use-contacts";
import type { ContactListItem } from "../types";

type Etiqueta = { id: string; name: string; color: string };

/**
 * Etiquetas de un contacto en la lista: todas visibles, una «×» al pasar el cursor para quitar (con «Deshacer») y un «+» al final
 * para agregar otra del catálogo. Los clics no abren la ficha.
 */
export function EtiquetasCelda({ contacto, catalogo, puedeEditar }: { contacto: ContactListItem; catalogo: Etiqueta[]; puedeEditar: boolean }) {
  const { etiquetar, desetiquetar } = useListaActions();
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState("");
  const puestas = new Set(contacto.tags.map((t) => t.tag.id));
  const disponibles = catalogo.filter((t) => !puestas.has(t.id) && t.name.toLowerCase().includes(filtro.trim().toLowerCase()));

  return (
    <div className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {contacto.tags.map((t) => (
        <TagChip
          key={t.tag.id}
          name={t.tag.name}
          color={t.tag.color}
          ai={t.source === "AI"}
          removeOnHover
          onRemove={puedeEditar ? () => desetiquetar.mutate({ personId: contacto.id, tagId: t.tag.id, nombre: t.tag.name }) : undefined}
        />
      ))}
      {puedeEditar ? (
        <Popover
          open={abierto}
          onOpenChange={(v) => {
            setAbierto(v);
            if (!v) setFiltro("");
          }}
          label="Agregar etiqueta"
          className="w-64"
          trigger={
            <button type="button" aria-label="Agregar etiqueta" title="Agregar etiqueta" className="inline-flex size-6 items-center justify-center rounded-md border border-dashed border-border text-muted transition hover:border-foreground/40 hover:bg-surface-2 hover:text-foreground">
              <Plus className="size-3.5" />
            </button>
          }
        >
          <Input autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar etiqueta" aria-label="Buscar etiqueta" className="h-8" />
          <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
            {disponibles.length === 0 ? (
              <li className="px-2 py-3 text-center text-[12.5px] text-muted">{catalogo.length === puestas.size ? "Ya tiene todas las etiquetas" : "Sin resultados"}</li>
            ) : (
              disponibles.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                    onClick={() => {
                      etiquetar.mutate({ personId: contacto.id, tagId: t.id });
                      setAbierto(false);
                    }}
                  >
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} aria-hidden />
                    <span className="truncate">{t.name}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </Popover>
      ) : null}
    </div>
  );
}
