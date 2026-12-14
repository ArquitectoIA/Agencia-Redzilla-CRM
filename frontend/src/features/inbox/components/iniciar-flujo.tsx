"use client";

import { useState } from "react";
import { Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useFlujosDePrimerContacto, useIniciarFlujo } from "../hooks/use-inbox";

/** En el celular la ventana sube desde abajo y ocupa todo el ancho; en el computador va al centro. */
const COMO_HOJA = "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none";

/** Iniciar con un flujo un chat en el que la persona aún no ha escrito: se elige y sale al momento. */
export function IniciarFlujo({ conversationId, open, onOpenChange }: { conversationId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Iniciar con un flujo" description="Flujos que empiezan con una plantilla aprobada. Sale al momento." className={COMO_HOJA}>
      {/* El contenido se desmonta al cerrar: cada apertura empieza de cero. */}
      <Contenido conversationId={conversationId} onCerrar={() => onOpenChange(false)} />
    </Dialog>
  );
}

function Contenido({ conversationId, onCerrar }: { conversationId: string; onCerrar: () => void }) {
  const flujos = useFlujosDePrimerContacto(conversationId);
  const iniciar = useIniciarFlujo(conversationId);
  const [elegido, setElegido] = useState("");
  return (
    <div className="space-y-4">
      {flujos.isPending ? (
        <Skeleton className="h-11 w-full" />
      ) : flujos.error ? (
        <p role="alert" className="text-sm text-danger">
          {flujos.error.message}
        </p>
      ) : flujos.data.length === 0 ? (
        <p className="text-sm text-muted">Ningún flujo activo empieza con una plantilla que se pueda enviar en este chat. Un gerente puede prepararlo en Automatizaciones.</p>
      ) : (
        <div role="radiogroup" aria-label="Flujo" className="space-y-2">
          {flujos.data.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={elegido === f.id}
              onClick={() => setElegido(f.id)}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm font-medium transition",
                elegido === f.id ? "border-brand bg-brand-soft/60 ring-2 ring-brand/25" : "border-border hover:border-brand/40 hover:bg-surface-2/60",
              )}
            >
              <Workflow aria-hidden className="size-4 shrink-0 text-info" />
              <span className="min-w-0 break-words">{f.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2 max-sm:flex-col-reverse">
        <Button size="lg" variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button size="lg" variant="primary" disabled={!elegido} loading={iniciar.isPending} onClick={() => iniciar.mutate(elegido, { onSuccess: onCerrar })}>
          Iniciar flujo
        </Button>
      </div>
    </div>
  );
}
