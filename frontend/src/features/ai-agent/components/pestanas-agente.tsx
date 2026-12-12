"use client";

import { cn } from "@/lib/utils";
import { useRaya } from "@/features/contacts/components/raya-pestana";

export type PestanaId = "resumen" | "atencion" | "aprendizaje" | "proveedores" | "consumo";

export const PESTANAS: { id: PestanaId; etiqueta: string }[] = [
  { id: "resumen", etiqueta: "Resumen" },
  { id: "atencion", etiqueta: "Atención al cliente" },
  { id: "aprendizaje", etiqueta: "Trabajo interno y aprendizaje" },
  { id: "proveedores", etiqueta: "Proveedores" },
  { id: "consumo", etiqueta: "Consumo y límites" },
];

/** Una pestaña pedida por la dirección solo vale si existe y la persona puede verla; si no, se abre «Resumen». */
export function pestanaValida(pedida: string | null, visibles: PestanaId[]): PestanaId {
  return visibles.find((p) => p === pedida) ?? "resumen";
}

/** Barra de pestañas de la sección «Agente de IA»; la activa lleva la raya roja que se desliza. */
export function PestanasAgente({ visibles, activa, onChange }: { visibles: PestanaId[]; activa: PestanaId; onChange: (p: PestanaId) => void }) {
  const { lista, raya } = useRaya();
  return (
    <div ref={lista} role="tablist" aria-label="Secciones del agente de IA" className="relative flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {PESTANAS.filter((p) => visibles.includes(p.id)).map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          id={`pestana-${p.id}`}
          aria-selected={activa === p.id}
          aria-controls="panel-agente"
          onClick={() => onChange(p.id)}
          className={cn("shrink-0 px-3.5 py-2.5 text-[13.5px] font-medium whitespace-nowrap transition-colors", activa === p.id ? "text-foreground" : "text-muted hover:text-foreground")}
        >
          {p.etiqueta}
        </button>
      ))}
      {raya}
    </div>
  );
}
