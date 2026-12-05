"use client";

import { Eye, EyeOff, StickyNote } from "lucide-react";
import { useVista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";

/** Un interruptor visible: muestra u oculta un tipo de nota dentro del chat. */
function Interruptor({ activo, alCambiar, nombre, color }: { activo: boolean; alCambiar: (v: boolean) => void; nombre: string; color: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={`${activo ? "Ocultar" : "Mostrar"} ${nombre.toLowerCase()}`}
      onClick={() => alCambiar(!activo)}
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition",
        activo ? "border-border bg-surface text-foreground" : "border-dashed border-border bg-transparent text-muted line-through decoration-muted/60",
      )}
    >
      <span aria-hidden className={cn("size-2.5 rounded-full", color, !activo && "opacity-40")} />
      {nombre}
      {activo ? <Eye className="size-3.5 text-muted" /> : <EyeOff className="size-3.5" />}
    </button>
  );
}

/**
 * La franja de arriba del chat con la que se ven u ocultan las notas: las internas del equipo (amarillas) y las del sistema
 * (violetas). Solo cambia lo que se muestra; las notas siguen guardadas. Se recuerda en este navegador.
 */
export function FiltroDeNotas() {
  const verNotas = useVista((s) => s.verNotas);
  const verSistema = useVista((s) => s.verNotasDelSistema);
  const setVerNotas = useVista((s) => s.setVerNotas);
  const setVerSistema = useVista((s) => s.setVerNotasDelSistema);
  return (
    <div role="group" aria-label="Notas del chat" className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface px-4 py-1.5">
      <span className="mr-1 inline-flex items-center gap-1 text-[12px] text-muted">
        <StickyNote className="size-3.5" /> Notas:
      </span>
      <Interruptor activo={verNotas} alCambiar={setVerNotas} nombre="Notas de asesores" color="bg-amber-400" />
      <Interruptor activo={verSistema} alCambiar={setVerSistema} nombre="Notas del sistema" color="bg-violet-500" />
    </div>
  );
}
