"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Grupo } from "../agenda";
import type { Task } from "../types";

export type Forma = "lista" | "tablero";
type Pintar = (t: Task, orden: number) => ReactNode;

/** El encabezado de un grupo se queda arriba mientras se baja por sus tareas. */
function Titulo({ g, primero }: { g: Grupo; primero: boolean }) {
  if (g.sinTitulo) return primero ? null : <hr className="my-3 border-border" />;
  return (
    <h3 className={cn("sticky top-0 z-10 flex items-center gap-2 bg-background py-2 text-[12px] font-bold tracking-wide uppercase", g.alerta ? "text-danger" : "text-muted")}>
      {g.titulo}
      <span className="tabular-nums">· {g.tareas.length}</span>
      <span className="h-px flex-1 bg-border" aria-hidden />
    </h3>
  );
}

/** La agenda como lista de tarjetas. */
export function Grupos({ grupos, pintar }: { grupos: Grupo[]; pintar: Pintar }) {
  return grupos.map((g, i) => (
    <section key={g.titulo} aria-label={g.titulo} className="space-y-2">
      <Titulo g={g} primero={!i} />
      <ul className="space-y-3">{g.tareas.map((t, j) => pintar(t, j))}</ul>
    </section>
  ));
}
