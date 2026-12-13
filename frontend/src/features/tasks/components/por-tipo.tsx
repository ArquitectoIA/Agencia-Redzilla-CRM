"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { TIPOS, avanceSemana, tipoDe } from "../agenda";
import type { Task, TaskKind } from "../types";

/** El medidor: un arco que se llena y una aguja que gira hasta el porcentaje. */
function Medidor({ valor, color, etiqueta }: { valor: number; color: string; etiqueta: string }) {
  const suave = "transition-all duration-700 ease-out motion-reduce:transition-none";
  return (
    <svg viewBox="0 0 200 116" role="img" aria-label={etiqueta} className="mx-auto w-full max-w-[13rem]">
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" className="stroke-surface-2 dark:stroke-white/10" strokeWidth="24" strokeLinecap="round" />
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" strokeWidth="24" strokeLinecap="round" pathLength="100" strokeDasharray={`${valor} 100`} className={cn(suave, !valor && "opacity-0")} style={{ stroke: color }} />
      <path d="M62 100 A38 38 0 0 1 138 100" fill="none" className="stroke-surface-2 dark:stroke-white/10" strokeWidth="10" />
      <g className={suave} style={{ transform: `rotate(${valor * 1.8}deg)`, transformOrigin: "100px 100px" }}>
        {/* La marca punteada sobre el arco señala hasta dónde se llegó. */}
        <line x1="4" y1="100" x2="34" y2="100" stroke="var(--foreground)" strokeWidth="1.5" strokeDasharray="3 2" />
        <line x1="100" y1="100" x2="52" y2="100" stroke="var(--foreground)" strokeWidth="5" strokeLinecap="round" />
      </g>
      <circle cx="100" cy="100" r="11" fill="var(--surface)" stroke="var(--foreground)" strokeWidth="6" />
    </svg>
  );
}

/** El anillo de cada tipo, con su ícono en el centro. */
function Anillo({ valor, color, children }: { valor: number; color: string; children: React.ReactNode }) {
  return (
    <span className="relative grid size-11 shrink-0 place-items-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="15.5" fill="none" className="stroke-border dark:stroke-white/15" strokeWidth="3.5" />
        <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength="100" strokeDasharray={`${valor} 100`} className={cn("transition-all duration-700 motion-reduce:transition-none", !valor && "opacity-0")} style={{ stroke: color }} />
      </svg>
      {children}
    </span>
  );
}

/**
 * Cómo va la semana y cuánto queda de cada tipo. Tocar un tipo mueve el medidor a ese tipo y filtra la agenda;
 * tocarlo otra vez la deja completa.
 */
export function PorTipo({ pendientes, cerradas, ahora, elegido, onElegir }: { pendientes: Task[]; cerradas: Task[]; ahora: Date; elegido: TaskKind | null; onElegir: (k: TaskKind | null) => void }) {
  // Arranca en cero para que al entrar se vea llenarse.
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setListo(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const filas = (Object.keys(TIPOS) as TaskKind[]).map((k) => {
    const suyas = pendientes.filter((t) => tipoDe(t) === k);
    return { k, ...TIPOS[k], n: suyas.length, atrasadas: suyas.filter((t) => new Date(t.dueAt) < ahora).length, ...avanceSemana(suyas, cerradas.filter((t) => tipoDe(t) === k), ahora) };
  });
  const general = avanceSemana(pendientes, cerradas, ahora);
  const activa = filas.find((f) => f.k === elegido);
  const { hechas, total, porcentaje } = activa ?? general;
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-[15px] font-bold">Clasificación Tareas</p>
        {elegido ? (
          <button type="button" onClick={() => onElegir(null)} className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[12px] font-semibold text-brand">
            Ver todos
          </button>
        ) : null}
      </div>
      <div className="mt-3">
        <Medidor valor={listo ? (porcentaje ?? 0) : 0} color={activa?.color ?? "var(--brand)"} etiqueta={porcentaje === null ? "Nada por hacer esta semana" : `${porcentaje}% de las tareas de esta semana hechas`} />
        <p className="mt-1 text-center text-[12.5px] text-muted">
          {porcentaje === null ? (
            "Nada por hacer esta semana."
          ) : (
            <>
              Llevas <strong className="text-[15px] text-foreground">{porcentaje}%</strong> de {activa ? activa.texto.toLowerCase() : "la semana"}: {hechas} de {total}.
            </>
          )}
        </p>
      </div>
      <div className="mt-3 space-y-1.5">
        {filas.map(({ k, texto, icono: Icono, color, n, atrasadas, porcentaje: avance }) => (
          <button key={k} type="button" aria-pressed={elegido === k} aria-label={`${texto}: ${n} pendientes, ${atrasadas} vencidas`} onClick={() => onElegir(elegido === k ? null : k)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition hover:translate-x-0.5 hover:bg-surface-2 motion-reduce:hover:translate-x-0", elegido === k ? "bg-surface-2" : "border-border", elegido && elegido !== k && "opacity-45")} style={elegido === k ? { borderColor: color } : undefined}>
            <Anillo valor={listo ? (avance ?? 0) : 0} color={color}>
              <Icono className="size-4" style={{ color }} aria-hidden />
            </Anillo>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{texto}</span>
              <span className={cn("block text-[11.5px]", atrasadas ? "font-semibold text-danger" : "text-muted")}>{atrasadas ? `${atrasadas} ${atrasadas === 1 ? "vencida" : "vencidas"}` : avance === null ? "Sin tareas esta semana" : `${avance}% hecho`}</span>
            </span>
            <span className="pr-1 font-display text-2xl leading-none font-bold tabular-nums">{n}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
