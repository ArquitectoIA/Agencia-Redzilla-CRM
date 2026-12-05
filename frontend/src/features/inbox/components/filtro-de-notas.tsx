"use client";

import { useState } from "react";
import { Check, ChevronDown, EyeOff } from "lucide-react";
import { useVista } from "@/features/shell/store/vista.store";
import { cn } from "@/lib/utils";

function Casilla({ marcada, alCambiar, texto }: { marcada: boolean; alCambiar: (v: boolean) => void; texto: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={marcada} onClick={() => alCambiar(!marcada)} className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2">
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition", marcada ? "border-brand bg-brand text-white" : "border-foreground/50 bg-surface-2")}>
        {marcada ? <Check className="size-3.5" strokeWidth={3} /> : null}
      </span>
      {texto}
    </button>
  );
}

/**
 * «Ocultar notas», debajo de las notas de la ficha: despliega dos casillas que se pueden marcar a la vez, una para las notas
 * de los asesores y otra para las del sistema. Solo cambia lo que se ve en el chat; nada se borra. Se recuerda en este navegador.
 */
export function OcultarNotas() {
  const [abierto, setAbierto] = useState(false);
  const verNotas = useVista((s) => s.verNotas);
  const verSistema = useVista((s) => s.verNotasDelSistema);
  const setVerNotas = useVista((s) => s.setVerNotas);
  const setVerSistema = useVista((s) => s.setVerNotasDelSistema);
  const ocultas = Number(!verNotas) + Number(!verSistema);
  return (
    <div className="mt-3 border-t border-border pt-2">
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] font-medium hover:bg-surface-2"
      >
        <EyeOff className="size-4 text-muted" />
        Ocultar notas
        {ocultas ? <span className="rounded-full bg-brand-soft px-1.5 text-[11px] font-semibold text-brand">{ocultas}</span> : null}
        <ChevronDown className={cn("ml-auto size-4 text-muted transition-transform", abierto && "rotate-180")} />
      </button>
      {abierto ? (
        <div role="group" aria-label="Notas que se ocultan en el chat" className="mt-1 space-y-0.5">
          <Casilla marcada={!verNotas} alCambiar={(oculta) => setVerNotas(!oculta)} texto="Ocultar notas de asesores" />
          <Casilla marcada={!verSistema} alCambiar={(oculta) => setVerSistema(!oculta)} texto="Ocultar notas del sistema" />
        </div>
      ) : null}
    </div>
  );
}
