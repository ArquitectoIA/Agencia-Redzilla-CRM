"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { QuickReply } from "../types";
import { useGestionarRespuestasRapidas, useQuickReplies } from "../hooks/use-inbox";

/** Botón de respuestas rápidas: lista para insertar y, para quien tiene permiso, crear, editar y borrar. */
export function RespuestasRapidas({ alElegir, nombre, disabled, abierto: abiertoDeFuera, alCambiarAbierto, ancla = false }: { alElegir: (q: QuickReply) => void; nombre: string; disabled?: boolean; abierto?: boolean; alCambiarAbierto?: (v: boolean) => void; ancla?: boolean }) {
  const { data: respuestas } = useQuickReplies();
  const rol = useActiveAccount()?.role;
  const puedeGestionar = !!rol && ["OWNER", "ADMIN", "MANAGER"].includes(rol);
  const { crear, editar, borrar } = useGestionarRespuestasRapidas();
  const [abiertoPropio, setAbiertoPropio] = useState(false);
  const abierto = abiertoDeFuera ?? abiertoPropio;
  const setAbierto = alCambiarAbierto ?? setAbiertoPropio;
  const [edicion, setEdicion] = useState<{ id?: string; shortcut: string; content: string } | null>(null);

  const guardar = () => {
    if (!edicion) return;
    const shortcut = edicion.shortcut.trim().toLowerCase();
    const content = edicion.content.trim();
    if (!shortcut || !content) return;
    const alTerminar = { onSuccess: () => setEdicion(null) };
    if (edicion.id) editar.mutate({ id: edicion.id, shortcut, content }, alTerminar);
    else crear.mutate({ shortcut, content }, alTerminar);
  };

  return (
    <Popover
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (!v) setEdicion(null);
      }}
      align="start"
      side="top"
      className="w-[340px]"
      trigger={
        ancla ? (
          // En el celular se abre desde el «+» de la caja: este punto invisible solo le da al panel dónde apoyarse.
          <button type="button" tabIndex={-1} aria-hidden className="pointer-events-none size-px opacity-0" />
        ) : (
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Respuestas rápidas" title="Respuestas rápidas" disabled={disabled}>
            <Zap />
          </Button>
        )
      }
    >
      {edicion ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
          <p className="text-sm font-semibold">{edicion.id ? "Editar respuesta rápida" : "Nueva respuesta rápida"}</p>
          <label className="block text-[12px] text-muted">
            Atajo (solo minúsculas, números, - y _)
            <input
              value={edicion.shortcut}
              onChange={(e) => setEdicion({ ...edicion, shortcut: e.target.value })}
              maxLength={30}
              placeholder="precio"
              className="mt-1 h-8 w-full rounded-lg border border-border bg-surface-2/60 px-2.5 text-[13px] text-foreground outline-none focus:border-brand/40"
            />
          </label>
          <label className="block text-[12px] text-muted">
            Texto (puedes usar {"{{nombre}}"})
            <textarea
              value={edicion.content}
              onChange={(e) => setEdicion({ ...edicion, content: e.target.value })}
              maxLength={1000}
              rows={4}
              className="mt-1 w-full resize-none rounded-lg border border-border bg-surface-2/60 px-2.5 py-1.5 text-[13px] text-foreground outline-none focus:border-brand/40"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEdicion(null)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" loading={crear.isPending || editar.isPending} disabled={!edicion.shortcut.trim() || !edicion.content.trim()}>
              Guardar
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Respuestas rápidas</p>
            {puedeGestionar ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEdicion({ shortcut: "", content: "" })}>
                <Plus /> Nueva
              </Button>
            ) : null}
          </div>
          <ul className="scroll-thin max-h-56 space-y-0.5 overflow-y-auto">
            {respuestas?.map((q) => (
              <li key={q.id} className="group flex items-start gap-1 rounded-lg hover:bg-surface-2">
                <button
                  type="button"
                  onClick={() => {
                    alElegir({ ...q, content: q.content.replace(/\{\{\s*nombre\s*\}\}/g, nombre) });
                    setAbierto(false);
                  }}
                  className="min-w-0 flex-1 px-2 py-1.5 text-left"
                >
                  <span className="text-[13px] font-semibold text-brand">/{q.shortcut}</span>
                  <span className="line-clamp-2 block text-[13px] text-muted">{q.content}</span>
                </button>
                {puedeGestionar ? (
                  <span className="flex shrink-0 gap-0.5 py-1 pr-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Editar /${q.shortcut}`} onClick={() => setEdicion({ id: q.id, shortcut: q.shortcut, content: q.content })}>
                      <Pencil />
                    </Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Borrar /${q.shortcut}`} onClick={() => borrar.mutate(q.id)}>
                      <Trash2 />
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
            {respuestas && !respuestas.length ? <li className="py-4 text-center text-[13px] text-muted">Aún no hay respuestas rápidas{puedeGestionar ? ": crea la primera con «Nueva»." : "."}</li> : null}
          </ul>
        </div>
      )}
    </Popover>
  );
}
