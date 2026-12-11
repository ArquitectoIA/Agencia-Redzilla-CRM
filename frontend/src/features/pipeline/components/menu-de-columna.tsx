"use client";

import { useState } from "react";
import { ArrowRightLeft, Check, ChevronDown, MoreVertical, Palette, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import { usePipelineMutations } from "../hooks/use-pipeline";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/primitives";
import type { BoardCard, Stage } from "../types";

/** Lista desplegable bien visible: borde oscuro, flecha y fondo propio (para que se note que se puede abrir y elegir). */
function Desplegable({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: React.ReactNode; label: string }) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-12 w-full cursor-pointer appearance-none rounded-xl border-2 border-foreground/40 bg-surface-2 pr-11 pl-4 text-[15px] font-semibold text-foreground shadow-sm transition outline-none hover:border-foreground/70 focus:border-brand focus:ring-4 focus:ring-brand/20"
      >
        {children}
      </select>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2 my-auto grid size-8 place-items-center rounded-lg bg-foreground/10">
        <ChevronDown className="size-5" />
      </span>
    </div>
  );
}

/**
 * El ⋮ de una columna: cambiarle el nombre, pasar todos sus contactos a otra columna y eliminarla (cualquier columna, también
 * Ganado y Perdido; solo hace falta que quede al menos una abierta).
 */
const COLORES = ["#71717a", "#ef4444", "#f97316", "#f59e0b", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899"];

/** Paleta de colores de la columna, con un color a gusto. */
function SelectorDeColor({ color, onChange }: { color: string; onChange: (c: string) => void }) {
  const personalizado = !COLORES.includes(color);
  return (
          <div>
            <p className="mb-1.5 text-[13px] font-semibold">Color</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color de la columna">
              {COLORES.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Color ${c}`} onClick={() => onChange(c)} className={cn("grid size-8 cursor-pointer place-items-center rounded-full text-white transition", color === c ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface" : "hover:scale-110")} style={{ background: c }}>
                  {color === c ? <Check className="size-4" /> : null}
                </button>
              ))}
              {/* Color a gusto: abre la paleta del navegador. */}
              <label
                title="Elegir otro color"
                className={cn("relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full text-white transition", personalizado ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface" : "hover:scale-110")}
                style={{ background: personalizado ? color : "conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #8b5cf6, #ec4899, #ef4444)" }}
              >
                {personalizado ? <Check className="pointer-events-none size-4" /> : <Plus className="pointer-events-none size-4 drop-shadow" />}
                <input type="color" value={color} onChange={(e) => onChange(e.target.value)} aria-label="Color personalizado" className="absolute inset-0 size-full cursor-pointer opacity-0" />
              </label>
            </div>
          </div>
  );
}

export function MenuDeColumna({ stage, cards, otrasAbiertas, abiertasEnTotal }: { stage: Stage; cards: BoardCard[]; otrasAbiertas: Stage[]; abiertasEnTotal: number }) {
  const cuantas = cards.length;
  const { renameStage, deleteStage, moveAllFromStage } = usePipelineMutations();
  const [dialogo, setDialogo] = useState<"renombrar" | "mover" | "eliminar" | null>(null);
  const [nombre, setNombre] = useState(stage.name);
  const [color, setColor] = useState(stage.color ?? COLORES[0]);
  // Probabilidad de compra de la etapa (solo en las abiertas de venta): con ella se calcula el «esperado».
  const [probTxt, setProbTxt] = useState(String(stage.probability));
  const probabilidad = Math.min(100, Math.max(0, Math.round(Number(probTxt) || 0)));
  const cambios = { stageId: stage.id, name: nombre.trim(), color, ...(stage.kind === "OPEN" && !stage.flow ? { probability: probabilidad } : {}) };
  const [destino, setDestino] = useState("");
  // Contactos marcados para «Mover contactos…».
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const todosMarcados = cards.length > 0 && marcados.size === cards.length;
  const alternar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const puedeEliminar = stage.kind !== "OPEN" || abiertasEnTotal > 1;
  const cerrar = () => setDialogo(null);
  const nombreDestino = otrasAbiertas.find((s) => s.id === destino)?.name;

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
              setColor(stage.color ?? COLORES[0]);
              setProbTxt(String(stage.probability));
              setDialogo("renombrar");
            }}
          >
            <Palette /> Personalizar columna…
          </DropdownItem>
          {otrasAbiertas.length > 0 ? (
            <DropdownItem
              onSelect={() => {
                setDestino(otrasAbiertas[0].id);
                setMarcados(new Set());
                setDialogo("mover");
              }}
            >
              <ArrowRightLeft /> Mover contactos…
            </DropdownItem>
          ) : null}
          {puedeEliminar ? (
            <DropdownItem
              onSelect={() => {
                setDestino(otrasAbiertas[0]?.id ?? "none");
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
        title="Personalizar la columna"
        description="Cambia el nombre, el color de fondo y la probabilidad de compra."
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={!nombre.trim()} loading={renameStage.isPending} onClick={() => renameStage.mutate(cambios, { onSuccess: cerrar })}>
              Guardar
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nombre">
            <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} aria-label="Nombre de la columna" onKeyDown={(e) => e.key === "Enter" && nombre.trim() && renameStage.mutate(cambios, { onSuccess: cerrar })} />
          </Field>
          <SelectorDeColor color={color} onChange={setColor} />
          {stage.kind === "OPEN" && !stage.flow ? (
            <Field label="¿Qué tan probable es que las personas en esta etapa realicen una compra?" hint="Con este porcentaje se calcula el «esperado» de la columna: el total por esta probabilidad.">
              <div className="flex items-center gap-2">
                <input type="range" min={0} max={100} step={5} value={probabilidad} onChange={(e) => setProbTxt(e.target.value)} aria-label="Probabilidad de compra (barra)" className="h-2 min-w-0 flex-1 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                <Input type="number" inputMode="numeric" min={0} max={100} value={probTxt} onChange={(e) => setProbTxt(e.target.value)} aria-label="Probabilidad de compra (%)" className="w-20 text-right" />
                <span className="text-sm text-muted">%</span>
              </div>
            </Field>
          ) : null}
          <div className="overflow-hidden rounded-xl border border-border" aria-hidden>
            <div className="h-1" style={{ background: color }} />
            <p className="px-3 py-2 text-[14px] font-bold" style={{ backgroundImage: `linear-gradient(color-mix(in srgb, ${color} 9%, transparent), color-mix(in srgb, ${color} 9%, transparent))` }}>
              {nombre || "Nombre de la columna"}
            </p>
            <div className="h-8 border-t border-border" style={{ backgroundImage: `linear-gradient(color-mix(in srgb, ${color} 24%, transparent), color-mix(in srgb, ${color} 24%, transparent))` }} />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={dialogo === "mover"}
        onOpenChange={(v) => !v && cerrar()}
        title={`Mover contactos de «${stage.name}»`}
        description="Marca los contactos que quieres pasar (todos o solo algunos) y elige la columna de destino."
        footer={
          <>
            <Button variant="ghost" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!destino || marcados.size === 0}
              loading={moveAllFromStage.isPending}
              onClick={() => moveAllFromStage.mutate({ stageId: stage.id, toStageId: destino, opportunityIds: [...marcados] }, { onSuccess: cerrar })}
            >
              {marcados.size === 0 ? "Mover" : marcados.size === 1 ? "Mover 1 contacto" : `Mover ${marcados.size} contactos`}
            </Button>
          </>
        }
      >
        {cards.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-input/60 py-8 text-center text-sm text-muted">Esta columna no tiene contactos a la vista (revisa los filtros).</p>
        ) : (
          <div className="overflow-hidden rounded-xl border-2 border-foreground/25">
            <label className="flex cursor-pointer items-center gap-3 border-b border-border bg-surface-2 px-3.5 py-2.5 text-[14px] font-bold">
              <input
                type="checkbox"
                checked={todosMarcados}
                onChange={() => setMarcados(todosMarcados ? new Set() : new Set(cards.map((c) => c.id)))}
                className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]"
              />
              Seleccionar todos
              <span className="ml-auto text-[12.5px] font-medium text-muted">
                {marcados.size} de {cards.length}
              </span>
            </label>
            <ul className="scroll-thin max-h-64 divide-y divide-border overflow-y-auto" aria-label="Contactos de la columna">
              {cards.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2 text-sm hover:bg-surface-2/60">
                    <input type="checkbox" checked={marcados.has(c.id)} onChange={() => alternar(c.id)} className="size-4 shrink-0 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                    <Avatar name={c.person.name ?? c.title} size={28} />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.person.name ?? c.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-4">
          <Field label="Pasarlos a la columna">
            <Desplegable value={destino} onChange={setDestino} label="Columna de destino">
              {otrasAbiertas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Desplegable>
          </Field>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">Para cerrar contactos como ganados o perdidos, arrástralos uno por uno: piden el valor o el motivo.</p>
      </Dialog>

      <Dialog
        open={dialogo === "eliminar"}
        onOpenChange={(v) => !v && cerrar()}
        title={`¿Eliminar la columna «${stage.name}»?`}
        description={cuantas > 0 ? `Tiene ${cuantas} ${cuantas === 1 ? "contacto" : "contactos"}. Elige qué pasa con ellos; los contactos y sus chats nunca se borran.` : "Si tuviera contactos (por ejemplo, ocultos por los filtros), elige qué pasa con ellos; los contactos y sus chats nunca se borran."}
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
        <Field label="¿Qué pasa con los contactos de esta columna?">
          <Desplegable value={destino} onChange={setDestino} label="Qué pasa con los contactos">
            {otrasAbiertas.map((s) => (
              <option key={s.id} value={s.id}>
                Pasar a «{s.name}»
              </option>
            ))}
            <option value="none">No pasar a ninguno</option>
          </Desplegable>
        </Field>
        <p className={`mt-3 rounded-lg px-3 py-2 text-[13px] ${destino === "none" ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"}`}>
          {destino === "none" ? "Los contactos de esta columna quedarán FUERA del embudo. Siguen en Contactos y en la Bandeja, con sus chats." : `Los contactos pasan a la columna «${nombreDestino ?? ""}».`}
        </p>
      </Dialog>
    </>
  );
}

/** Al final del tablero: una columna nueva (queda antes de Ganado y Perdido). */
export function BotonAgregarColumna({ pipelineId, libre = false }: { pipelineId: string; /** Embudo libre: ofrece también la columna libre (de proceso), que viene elegida. */ libre?: boolean }) {
  const { addStage } = usePipelineMutations();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [probTxt, setProbTxt] = useState("10");
  const tipoInicial = libre ? "FREE" : "OPEN";
  const [tipo, setTipo] = useState<"OPEN" | "WON" | "LOST" | "FREE">(tipoInicial);
  // Sin tocar el color, Ganado y Perdido nacen verde y rojo; con la paleta se elige otro.
  const [colorElegido, setColorElegido] = useState<string | null>(null);
  const colorMostrado = colorElegido ?? (tipo === "WON" ? "#16a34a" : tipo === "LOST" ? "#dc2626" : COLORES[0]);
  const probabilidad = Math.min(100, Math.max(0, Math.round(Number(probTxt) || 0)));
  const cerrar = () => {
    setAbierto(false);
    setNombre("");
    setProbTxt("10");
    setTipo(tipoInicial);
    setColorElegido(null);
  };
  const guardar = () => nombre.trim() && addStage.mutate({ pipelineId, name: nombre.trim(), kind: tipo, ...(tipo === "OPEN" ? { probability: probabilidad } : {}), ...(colorElegido ? { color: colorElegido } : {}) }, { onSuccess: cerrar });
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
        description={tipo === "OPEN" || tipo === "FREE" ? "Queda después de las columnas abiertas y antes de las de cierre." : "Queda al final del embudo, con las columnas de cierre."}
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
        <div className="space-y-4">
          <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Ej.: Seguimiento, Demo agendada…" aria-label="Nombre de la columna" onKeyDown={(e) => e.key === "Enter" && guardar()} />
          <Field label="Tipo de columna">
            <div role="radiogroup" aria-label="Tipo de columna" className="grid gap-2">
              {([
                ...(libre ? ([["FREE", "Libre", "Un paso de tu proceso, sin dinero ni probabilidad (por ejemplo, «por responder»)."]] as const) : []),
                ["OPEN", "Oportunidad abierta", "Personas que aún pueden comprar o que están en un proceso."],
                ["WON", "Venta concretada", "Cierre con éxito: se pide el valor final."],
                ["LOST", "Venta perdida", "Cierre sin éxito: se pide el motivo."],
              ] as const).map(([valor, titulo, ayuda]) => (
                <label key={valor} className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-left transition", tipo === valor ? "border-brand bg-brand-soft" : "border-border hover:bg-foreground/[0.04]")}>
                  <input type="radio" name="tipo-de-columna" value={valor} checked={tipo === valor} onChange={() => setTipo(valor)} className="mt-1 accent-[var(--color-primary,#e11d2e)]" />
                  <span>
                    <span className="block text-[13.5px] font-semibold">{titulo}</span>
                    <span className="block text-[12px] text-muted">{ayuda}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>
          <SelectorDeColor color={colorMostrado} onChange={setColorElegido} />
          {tipo === "OPEN" ? (
            <Field label="¿Qué tan probable es que las personas en esta etapa realicen una compra?" hint="Con este porcentaje se calcula el «esperado» de la columna: el total por esta probabilidad.">
              <div className="flex items-center gap-2">
                <input type="range" min={0} max={100} step={5} value={probabilidad} onChange={(e) => setProbTxt(e.target.value)} aria-label="Probabilidad de compra (barra)" className="h-2 min-w-0 flex-1 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                <Input type="number" inputMode="numeric" min={0} max={100} value={probTxt} onChange={(e) => setProbTxt(e.target.value)} aria-label="Probabilidad de compra (%)" className="w-20 text-right" />
                <span className="text-sm text-muted">%</span>
              </div>
            </Field>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
