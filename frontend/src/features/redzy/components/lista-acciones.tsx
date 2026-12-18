"use client";

import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AccionDeRedzy } from "../api/redzy.service";
import { useAccionesDeRedzy, useDeshacerAccion } from "../hooks/use-acciones-redzy";

/** A cuántos afectó, en palabras de cada tipo de acción. */
export function afectados(a: Pick<AccionDeRedzy, "type" | "affected">) {
  const n = a.affected;
  if (a.type === "TAG_CONTACTS") return `${n} ${n === 1 ? "contacto" : "contactos"}`;
  if (a.type === "MOVE_STAGE") return `${n} ${n === 1 ? "oportunidad" : "oportunidades"}`;
  if (a.type === "SCHEDULE_MESSAGE") return `${n} ${n === 1 ? "mensaje" : "mensajes"}`;
  return `${n} ${n === 1 ? "seguimiento" : "seguimientos"}`;
}

function Fila({ a }: { a: AccionDeRedzy }) {
  const deshacer = useDeshacerAccion();
  const deshecha = a.status === "UNDONE";
  return (
    <li className="rounded-xl border border-border bg-surface p-3" data-testid="redzy-accion" data-estado={a.status}>
      <p className={cn("text-[15px] font-semibold break-words", deshecha && "text-muted line-through")}>{a.title}</p>
      <p className="mt-0.5 text-sm break-words text-muted">
        Afectó a <strong className="text-foreground tabular">{afectados(a)}</strong> · Aprobó {a.approvedByName} · {timeAgo(a.createdAt)}
      </p>
      {deshecha ? (
        <p className="mt-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13px] break-words">
          Deshecha por {a.undoneByName ?? "alguien del equipo"} {timeAgo(a.undoneAt)}
          {a.undoneCount !== null && a.undoneCount < a.affected ? ` · volvieron ${a.undoneCount} de ${a.affected}` : ""}
        </p>
      ) : a.canUndo ? (
        <Button variant="secondary" size="lg" className="mt-3 h-11 w-full" onClick={() => deshacer.mutate(a.id)} loading={deshacer.isPending}>
          <Undo2 /> Deshacer
        </Button>
      ) : a.cannotUndoReason ? (
        <p className="mt-2 text-[13px] break-words text-muted">{a.cannotUndoReason}</p>
      ) : null}
    </li>
  );
}

/** «Lo que hizo Redzy»: lo más reciente primero, con quién lo aprobó y el botón «Deshacer» donde se puede. */
export function ListaAcciones() {
  const q = useAccionesDeRedzy(true);
  if (q.isLoading) return <p className="py-6 text-center text-sm text-muted">Buscando lo que hizo Redzy…</p>;
  if (q.isError) return <p className="py-6 text-center text-sm text-danger">No pude cargar la lista. Intenta de nuevo.</p>;
  const items = q.data?.items ?? [];
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">Redzy todavía no ha hecho nada por ti. Pídele algo y aquí queda anotado.</p>;
  return (
    <ul className="space-y-3" aria-label="Lo que hizo Redzy">
      {items.map((a) => (
        <Fila key={a.id} a={a} />
      ))}
    </ul>
  );
}
