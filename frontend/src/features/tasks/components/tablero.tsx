"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { ESTADOS, estadoDe } from "../agenda";
import { FECHAS_RAPIDAS } from "../fechas-rapidas";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task } from "../types";

type Columna = "pendientes" | "vencidas" | "finalizadas";
const COLUMNAS_DEL_TABLERO: { id: Columna; texto: string; color: string }[] = [
  { id: "pendientes", texto: "Pendientes", color: ESTADOS.PENDIENTE.color },
  { id: "vencidas", texto: "Vencidas", color: ESTADOS.ATRASADO.color },
  { id: "finalizadas", texto: "Finalizadas", color: ESTADOS.HECHO.color },
];
const columnaDe = (t: Task, ahora: Date): Columna => {
  const e = estadoDe(t, ahora);
  return e === "PENDIENTE" ? "pendientes" : e === "ATRASADO" ? "vencidas" : "finalizadas";
};

function Arrastrable({ id, apagado, children }: { id: string; apagado: boolean; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, disabled: apagado });
  return (
    <div ref={setNodeRef} {...listeners} className={cn("select-none [-webkit-touch-callout:none]", !apagado && "cursor-grab", isDragging && "opacity-40")}>
      <ul>{children}</ul>
    </div>
  );
}

const MAXIMO_A_LA_VISTA = 6;

function ZonaDeColumna({ id, texto, color, cuantas, total, children }: { id: Columna; texto: string; color: string; cuantas: number; total: number; children: ReactNode }) {
  const parte = total ? Math.round((cuantas / total) * 100) : 0;
  // Se ven 6 tarjetas; el alto se mide de ellas mismas porque no todas miden igual.
  const lista = useRef<HTMLDivElement>(null);
  const [tope, setTope] = useState<number>();
  useLayoutEffect(() => {
    const el = lista.current;
    if (!el) return;
    const observador = new ResizeObserver(() => {
      const decima = el.children[MAXIMO_A_LA_VISTA - 1] as HTMLElement | undefined;
      setTope(el.children.length > MAXIMO_A_LA_VISTA && decima ? decima.offsetTop + decima.offsetHeight : undefined);
    });
    for (const hija of Array.from(el.children).slice(0, MAXIMO_A_LA_VISTA)) observador.observe(hija);
    return () => observador.disconnect();
  }, [cuantas]);
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} aria-label={texto} className={cn("@container flex min-h-64 min-w-0 flex-col rounded-2xl border-2 border-dashed border-transparent bg-surface-2 p-2 transition-colors", isOver && "border-brand/60 bg-brand-soft")}>
      <h3 className="flex items-center gap-2 px-1 py-1.5 text-[13px] font-bold">
        <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
        {texto}
        <span className="ml-auto text-muted tabular-nums">{cuantas}</span>
      </h3>
      {/* Qué parte del tablero está en esta columna. */}
      <div role="progressbar" aria-label={`${texto}: ${parte}% del tablero`} aria-valuenow={parte} aria-valuemin={0} aria-valuemax={100} className="mx-1 mb-2 h-1.5 overflow-hidden rounded-full bg-border">
        <span className="block h-full rounded-full transition-all duration-700 motion-reduce:transition-none" style={{ width: `${parte}%`, background: color }} />
      </div>
      <div ref={lista} data-lista className={cn("relative space-y-2", tope && "overflow-y-auto pr-1")} style={{ maxHeight: tope }}>
        {children}
      </div>
      {cuantas ? null : <p className="grid flex-1 place-items-center px-1 py-4 text-center text-[12px] text-muted">Nada aquí</p>}
    </section>
  );
}

/** Para volver a dejar pendiente algo que ya pasó de su hora hay que decir para cuándo. */
function NuevaFecha({ t, onMover, onClose }: { t: Task; onMover: (d: Date) => void; onClose: () => void }) {
  const [valor, setValor] = useState("");
  const [minimo] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="¿Para cuándo la dejas?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!valor || valor < minimo} onClick={() => onMover(new Date(valor))}>
            Mover
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">«{t.title}»</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {FECHAS_RAPIDAS.map((f) => (
          <Button key={f.texto} variant="secondary" onClick={() => onMover(f.aplicar(new Date(t.dueAt)))}>
            {f.texto}
          </Button>
        ))}
      </div>
      <Input type="datetime-local" aria-label="Otra fecha y hora" min={minimo} value={valor} onChange={(e) => setValor(e.target.value)} />
    </Dialog>
  );
}

/**
 * Las tareas en columnas por estado. Arrastrar una a otra columna hace lo que corresponde: a «Finalizadas» la marca hecha,
 * a «Pendientes» la recupera o le pide nueva fecha, y a «Vencidas» solo vuelve lo que de verdad ya pasó de su hora.
 */
export function Tablero({ tareas, ahora, puedeMover, pintar, onHecha }: { tareas: Task[]; ahora: Date; puedeMover: boolean; pintar: (t: Task, orden: number) => ReactNode; onHecha?: (t: Task) => void }) {
  const { complete, reopen, update } = useTaskMutations();
  const [agarrada, setAgarrada] = useState<Task | null>(null);
  const [reprogramando, setReprogramando] = useState<Task | null>(null);
  // Ratón: al mover unos píxeles. Dedo: manteniendo pulsado, para que deslizar siga bajando la pantalla.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));

  function soltar({ active, over }: DragEndEvent) {
    setAgarrada(null);
    const t = tareas.find((x) => x.id === active.id);
    const destino = over?.id as Columna | undefined;
    if (!t || !destino || destino === columnaDe(t, ahora)) return;
    const vencida = new Date(t.dueAt) < ahora;
    if (destino === "finalizadas") void complete.mutateAsync({ id: t.id }).then(() => onHecha?.(t), () => {});
    else if (destino === "vencidas") {
      if (t.status !== "OPEN" && vencida) reopen.mutate(t.id);
      else toast.info("Una tarea se vence sola cuando pasa su hora");
    } else if (t.status !== "OPEN" && !vencida) reopen.mutate(t.id);
    else setReprogramando(t);
  }

  function mover(t: Task, d: Date) {
    setReprogramando(null);
    const cambiar = () => update.mutate({ id: t.id, dueAt: d.toISOString() });
    if (t.status === "OPEN") cambiar();
    else reopen.mutate(t.id, { onSuccess: cambiar });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={(e) => setAgarrada(tareas.find((x) => x.id === e.active.id) ?? null)} onDragEnd={soltar} onDragCancel={() => setAgarrada(null)}>
      <div className="grid items-stretch gap-3 @[34rem]:grid-cols-3">
        {COLUMNAS_DEL_TABLERO.map((c) => {
          const suyas = tareas.filter((t) => columnaDe(t, ahora) === c.id);
          return (
            <ZonaDeColumna key={c.id} {...c} cuantas={suyas.length} total={tareas.length}>
              {suyas.map((t, j) => (
                <Arrastrable key={t.id} id={t.id} apagado={!puedeMover}>
                  {pintar(t, j)}
                </Arrastrable>
              ))}
            </ZonaDeColumna>
          );
        })}
      </div>
      <DragOverlay>{agarrada ? <div className="rotate-2 cursor-grabbing rounded-2xl border border-border bg-surface px-3 py-3 text-[14px] font-semibold shadow-pop">{agarrada.title}</div> : null}</DragOverlay>
      {reprogramando ? <NuevaFecha t={reprogramando} onClose={() => setReprogramando(null)} onMover={(d) => mover(reprogramando, d)} /> : null}
    </DndContext>
  );
}
