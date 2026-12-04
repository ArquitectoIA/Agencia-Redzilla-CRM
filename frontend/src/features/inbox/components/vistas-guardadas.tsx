"use client";

import { useState } from "react";
import { Bookmark, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useVistasGuardadas } from "../hooks/use-inbox";

/**
 * Vistas guardadas: la combinación de filtros de ahora con un nombre, para volver a ella con un toque. Son personales.
 * Lo que se guarda es la misma consulta que ya va en la dirección, así que aplicarla es ponerla de vuelta.
 */
export function VistasGuardadas({ consulta, onAplicar }: { consulta: string; onAplicar: (consulta: string) => void }) {
  const { lista, guardar, borrar } = useVistasGuardadas();
  const [nombre, setNombre] = useState("");
  const [abierto, setAbierto] = useState(false);
  const vistas = lista.data ?? [];
  const limpio = nombre.trim();

  return (
    <Popover
      align="end"
      label="Vistas guardadas"
      open={abierto}
      onOpenChange={setAbierto}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Vistas guardadas">
          <Bookmark />
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-sm font-semibold">Vistas guardadas</p>
        {vistas.length === 0 ? (
          <p className="text-[13px] text-muted">Aún no guardaste ninguna vista. Pon los filtros que quieras y guárdalos con un nombre.</p>
        ) : (
          <ul className="space-y-0.5">
            {vistas.map((v) => {
              const actual = v.query === consulta;
              return (
                <li key={v.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-current={actual}
                    onClick={() => {
                      onAplicar(v.query);
                      setAbierto(false);
                    }}
                    className={cn("min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-surface-2", actual && "bg-surface-2 font-semibold")}
                  >
                    {v.name}
                  </button>
                  <Button variant="ghost" size="icon-sm" onClick={() => borrar.mutate(v.id)} disabled={borrar.isPending} aria-label={`Borrar la vista ${v.name}`}>
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <form
          className="space-y-2 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!limpio) return;
            guardar.mutate({ name: limpio, query: consulta }, { onSuccess: () => setNombre("") });
          }}
        >
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Nombre de la vista" aria-label="Nombre de la vista" className="h-8" />
          <Button type="submit" size="sm" className="w-full" disabled={!limpio} loading={guardar.isPending}>
            Guardar vista actual
          </Button>
        </form>
      </div>
    </Popover>
  );
}
