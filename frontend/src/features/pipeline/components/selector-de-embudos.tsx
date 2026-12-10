"use client";

import { useState } from "react";
import { MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";
import { usePipelineMutations } from "../hooks/use-pipeline";
import type { Pipeline } from "../types";

/** Pestañas con los embudos de la cuenta. Quien administra puede crear, renombrar y borrar (solo si está vacío). */
export function SelectorDeEmbudos({ pipelines, activoId, onElegir }: { pipelines: Pipeline[]; activoId: string; onElegir: (id: string) => void }) {
  const account = useActiveAccount();
  const puedeAdministrar = account?.role === "OWNER" || account?.role === "ADMIN";
  const { createPipeline, renamePipeline, deletePipeline } = usePipelineMutations();
  const [dialogo, setDialogo] = useState<"crear" | "renombrar" | "borrar" | null>(null);
  const [nombre, setNombre] = useState("");
  const activo = pipelines.find((p) => p.id === activoId);

  const cerrar = () => {
    setDialogo(null);
    setNombre("");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Embudos de venta">
      {pipelines.map((p) => (
        <button
          key={p.id}
          role="tab"
          aria-selected={p.id === activoId}
          onClick={() => onElegir(p.id)}
          className={cn(
            "cursor-pointer rounded-full border px-4 py-1.5 text-[13.5px] font-semibold transition",
            p.id === activoId ? "border-brand bg-brand text-brand-foreground shadow-card" : "border-border bg-surface text-muted hover:border-brand/40 hover:text-foreground",
          )}
        >
          {p.name}
        </button>
      ))}
      {puedeAdministrar ? (
        <>
          <button onClick={() => setDialogo("crear")} className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-border-input px-3 py-1.5 text-[13px] font-medium text-muted transition hover:border-brand hover:text-brand">
            <Plus className="size-3.5" /> Nuevo embudo
          </button>
          <DropdownMenu>
            <DropdownTrigger asChild>
              <button aria-label="Opciones del embudo" className="cursor-pointer rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-foreground">
                <MoreVertical className="size-4" />
              </button>
            </DropdownTrigger>
            <DropdownContent align="start">
              <DropdownItem
                onSelect={() => {
                  setNombre(activo?.name ?? "");
                  setDialogo("renombrar");
                }}
              >
                <Pencil /> Cambiar nombre
              </DropdownItem>
              {!activo?.isDefault ? (
                <DropdownItem onSelect={() => setDialogo("borrar")} className="text-danger">
                  <Trash2 /> Borrar embudo
                </DropdownItem>
              ) : null}
            </DropdownContent>
          </DropdownMenu>
        </>
      ) : null}

      <Dialog
        open={dialogo === "crear" || dialogo === "renombrar"}
        onOpenChange={(v) => !v && cerrar()}
        title={dialogo === "crear" ? "Nuevo embudo" : "Cambiar nombre"}
        description={dialogo === "crear" ? "Nace con las etapas de siempre (Nuevo, Calificado, Propuesta…). Luego las puedes ajustar." : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!nombre.trim()}
              loading={createPipeline.isPending || renamePipeline.isPending}
              onClick={() => {
                if (dialogo === "crear") createPipeline.mutate(nombre.trim(), { onSuccess: (lista) => (onElegir(lista[lista.length - 1].id), cerrar()) });
                else renamePipeline.mutate({ id: activoId, name: nombre.trim() }, { onSuccess: cerrar });
              }}
            >
              {dialogo === "crear" ? "Crear" : "Guardar"}
            </Button>
          </>
        }
      >
        <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Ej.: Postventa, Alianzas…" />
      </Dialog>

      <Dialog
        open={dialogo === "borrar"}
        onOpenChange={(v) => !v && cerrar()}
        title={`¿Borrar «${activo?.name}»?`}
        description="Solo se puede borrar un embudo vacío. Si todavía tiene oportunidades, primero hay que pasarlas a otro embudo."
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={deletePipeline.isPending}
              onClick={() =>
                deletePipeline.mutate(activoId, {
                  onSuccess: (lista) => {
                    onElegir(lista.find((p) => p.isDefault)?.id ?? lista[0].id);
                    cerrar();
                  },
                })
              }
            >
              Borrar
            </Button>
          </>
        }
      />
    </div>
  );
}
