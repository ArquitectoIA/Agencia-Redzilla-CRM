"use client";

import { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResultadoRedzy } from "../api/redzy.service";
import { useDeshacerAccion } from "../hooks/use-acciones-redzy";

/** Cuántos segundos queda a la vista el aviso (después sigue en «Lo que hizo Redzy»). */
export const SEGUNDOS_DEL_AVISO = 10;

/**
 * El aviso de abajo tras cada acción: dice qué quedó hecho y ofrece «Deshacer» unos segundos. Va dentro del pie del panel, no
 * flotando: así nunca tapa la barra de abajo ni la de escribir, y se ve aunque el teclado esté abierto. Lo que no tiene vuelta
 * atrás no muestra el botón.
 */
export function AvisoDeshacer({ hechos }: { hechos: ResultadoRedzy[] }) {
  const [visible, setVisible] = useState(true);
  const [deshechos, setDeshechos] = useState<string[]>([]);
  const deshacer = useDeshacerAccion();

  useEffect(() => {
    const t = setTimeout(() => setVisible(false), SEGUNDOS_DEL_AVISO * 1000);
    return () => clearTimeout(t);
  }, []);

  const reversibles = hechos.filter((h) => h.reversible && !deshechos.includes(h.actionId));
  if (!visible || !reversibles.length) return null;
  return (
    <div role="status" aria-live="polite" data-testid="redzy-aviso-deshacer" className="mb-3 space-y-2 rounded-xl border border-border bg-surface-2 p-2.5">
      {reversibles.map((h) => (
        <div key={h.actionId} className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 basis-40 text-sm font-medium break-words">{h.title}</p>
          <Button
            variant="secondary"
            size="lg"
            className="h-11 shrink-0"
            loading={deshacer.isPending && deshacer.variables === h.actionId}
            onClick={() => deshacer.mutate(h.actionId, { onSuccess: () => setDeshechos((d) => [...d, h.actionId]) })}
          >
            <Undo2 /> Deshacer
          </Button>
        </div>
      ))}
    </div>
  );
}
