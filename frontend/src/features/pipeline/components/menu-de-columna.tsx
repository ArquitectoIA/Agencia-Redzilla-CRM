"use client";

import { useState } from "react";
import { MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { Field, Input, Select } from "@/components/ui/primitives";
import { usePipelineMutations } from "../hooks/use-pipeline";
import type { Stage } from "../types";

/** El ⋮ de una columna: cambiarle el nombre o eliminarla (las columnas Ganado y Perdido solo se pueden renombrar). */
export function MenuDeColumna({ stage, cuantas, otrasAbiertas, abiertasEnTotal }: { stage: Stage; cuantas: number; otrasAbiertas: Stage[]; abiertasEnTotal: number }) {
  const { renameStage, deleteStage } = usePipelineMutations();
  const [dialogo, setDialogo] = useState<"renombrar" | "eliminar" | null>(null);
  const [nombre, setNombre] = useState(stage.name);
  const [destino, setDestino] = useState("");
  const puedeEliminar = stage.kind === "OPEN" && abiertasEnTotal > 1;
  const cerrar = () => setDialogo(null);

  return (
    <>
      <DropdownMenu>
        <DropdownTrigger asChild>
          <button
            type="button"
            aria-label={`Opciones de la columna ${stage.name}`}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-foreground/10 hover:text-foreground data-[state=open]:bg-foreground/10"
          >
            <MoreVertical className="size-4" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="end">
          <DropdownItem
            onSelect={() => {
              setNombre(stage.name);
              setDialogo("renombrar");
            }}
          >
            <Pencil /> Cambiar nombre
          </DropdownItem>
          {puedeEliminar ? (
            <DropdownItem
              onSelect={() => {
                setDestino(otrasAbiertas[0]?.id ?? "");
                setDialogo("eliminar");
              }}
              className="text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger"
            >
              <Trash2 /> Eliminar columna
            </DropdownItem>
          ) : null}
        </DropdownContent>
      </DropdownMenu>

      <Dialog
        open={dialogo === "renombrar"}
        onOpenChange={(v) => !v && cerrar()}
        title="Cambiar nombre de la columna"
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={!nombre.trim()} loading={renameStage.isPending} onClick={() => renameStage.mutate({ stageId: stage.id, name: nombre.trim() }, { onSuccess: cerrar })}>
              Guardar
            </Button>
          </>
        }
      >
        <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} aria-label="Nombre de la columna" onKeyDown={(e) => e.key === "Enter" && nombre.trim() && renameStage.mutate({ stageId: stage.id, name: nombre.trim() }, { onSuccess: cerrar })} />
      </Dialog>

      <Dialog
        open={dialogo === "eliminar"}
        onOpenChange={(v) => !v && cerrar()}
        title={`¿Eliminar la columna «${stage.name}»?`}
        description={cuantas > 0 ? `Tiene ${cuantas} ${cuantas === 1 ? "oportunidad" : "oportunidades"}. Elige a qué columna pasan; nada se borra.` : "Si tuviera oportunidades (por ejemplo, ocultas por los filtros), pasan a la columna que elijas; nada se borra."}
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button variant="danger" disabled={!destino} loading={deleteStage.isPending} onClick={() => deleteStage.mutate({ stageId: stage.id, moveTo: destino || undefined }, { onSuccess: cerrar })}>
              Eliminar columna
            </Button>
          </>
        }
      >
        {(
          <Field label="Pasar las oportunidades a">
            <Select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Columna de destino">
              {otrasAbiertas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </Dialog>
    </>
  );
}

/** Al final del tablero: una columna nueva (queda antes de Ganado y Perdido). */
export function BotonAgregarColumna({ pipelineId }: { pipelineId: string }) {
  const { addStage } = usePipelineMutations();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const cerrar = () => {
    setAbierto(false);
    setNombre("");
  };
  const guardar = () => nombre.trim() && addStage.mutate({ pipelineId, name: nombre.trim() }, { onSuccess: cerrar });
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="flex h-14 w-[220px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-border-input/70 bg-foreground/[0.03] text-[13.5px] font-semibold text-muted transition hover:border-brand/50 hover:text-brand"
      >
        <Plus className="size-4" /> Agregar columna
      </button>
      <Dialog
        open={abierto}
        onOpenChange={(v) => !v && cerrar()}
        title="Agregar columna"
        description="Queda después de las columnas abiertas y antes de Ganado y Perdido."
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={!nombre.trim()} loading={addStage.isPending} onClick={guardar}>
              Agregar
            </Button>
          </>
        }
      >
        <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Ej.: Seguimiento, Demo agendada…" aria-label="Nombre de la columna" onKeyDown={(e) => e.key === "Enter" && guardar()} />
      </Dialog>
    </>
  );
}
