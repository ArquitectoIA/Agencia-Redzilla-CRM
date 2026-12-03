"use client";

import { Archive, ArchiveRestore, CheckCircle2, MailOpen, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccionDeLote } from "../hooks/use-inbox";

/**
 * Barra de acciones al elegir varios chats: dice cuántos hay y deja actuar sobre todos a la vez. «Seleccionar todos»
 * marca los que ya están cargados en la lista, no los que faltan por cargar.
 */
export function BarraDeLote({
  elegidos,
  visibles,
  archivadas,
  ocupada,
  puedeAsignarse,
  onAccion,
  onTodos,
  onCancelar,
}: {
  elegidos: number;
  visibles: number;
  archivadas: boolean;
  ocupada: boolean;
  puedeAsignarse: boolean;
  onAccion: (accion: AccionDeLote) => void;
  onTodos: () => void;
  onCancelar: () => void;
}) {
  const sinElegir = elegidos === 0 || ocupada;
  return (
    <div role="toolbar" aria-label="Acciones sobre los chats elegidos" className="shrink-0 space-y-2 border-t border-border bg-surface px-3 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
      <div className="flex items-center gap-2 text-[13px]">
        <span aria-live="polite" className="font-semibold">
          {elegidos === 0 ? "Elige chats" : elegidos === 1 ? "1 elegido" : `${elegidos} elegidos`}
        </span>
        {elegidos < visibles ? (
          <button type="button" onClick={onTodos} className="font-medium text-brand hover:underline">
            Elegir todos ({visibles})
          </button>
        ) : null}
        <Button variant="ghost" size="icon-sm" onClick={onCancelar} aria-label="Cancelar selección" className="ml-auto">
          <X />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" disabled={sinElegir} onClick={() => onAccion("leer")}>
          <MailOpen /> Marcar leídos
        </Button>
        <Button size="sm" variant="secondary" disabled={sinElegir} onClick={() => onAccion(archivadas ? "desarchivar" : "archivar")}>
          {archivadas ? <ArchiveRestore /> : <Archive />} {archivadas ? "Desarchivar" : "Archivar"}
        </Button>
        {archivadas ? null : (
          <Button size="sm" variant="secondary" disabled={sinElegir} onClick={() => onAccion("resolver")}>
            <CheckCircle2 /> Resolver
          </Button>
        )}
        {puedeAsignarse && !archivadas ? (
          <Button size="sm" variant="secondary" disabled={sinElegir} onClick={() => onAccion("asignarme")}>
            <UserCheck /> Asignarme
          </Button>
        ) : null}
      </div>
    </div>
  );
}
