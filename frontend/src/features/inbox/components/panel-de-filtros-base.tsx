"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useSession } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";

/** Una fila de filtro: hover suave, y el activo con fondo tenue y una barrita de la marca a la izquierda. */
export const FILA =
  "group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-transparent before:transition-colors aria-pressed:bg-brand/10 aria-pressed:font-semibold aria-pressed:text-brand aria-pressed:before:bg-brand font-medium text-foreground hover:bg-surface-2 aria-pressed:hover:bg-brand/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

/** La cantidad: un círculo negro con el número en blanco, a la derecha. En «Vencidas» es rojo y en el filtro activo, de la marca. */
export function Cantidad({ n, peligro, etiqueta }: { n: number; peligro?: boolean; etiqueta?: string }) {
  return (
    <span
      aria-label={etiqueta}
      className={cn(
        "ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-[7px] px-1.5 tabular text-[11px] leading-none font-bold text-white dark:text-background",
        peligro ? "bg-danger dark:text-white" : "bg-foreground group-aria-pressed:bg-brand dark:group-aria-pressed:text-white",
      )}
    >
      {n}
    </span>
  );
}

const CLAVE = (usuario: string) => `redzy:filtros-cerrados:${usuario}`;

/** Qué secciones de la columna están cerradas: por persona, y se recuerda al volver (todas empiezan abiertas). */
const AVISO = "redzy:filtros-cerrados";
const alSuscribir = (cb: () => void) => {
  window.addEventListener(AVISO, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(AVISO, cb);
    window.removeEventListener("storage", cb);
  };
};

/** Las secciones de la columna de filtros de la Bandeja. */
const SECCIONES = ["asesores", "canales", "etapas", "etiquetas", "otros", "sistema", "atencion", "reparto"];

/** «Modo compacto»: pliega todas las secciones de la columna de filtros (true) o las deja todas abiertas (false) para esta persona. */
export function plegarSeccionesDeFiltros(usuario: string, plegar: boolean) {
  try {
    localStorage.setItem(CLAVE(usuario), JSON.stringify(plegar ? SECCIONES : []));
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
  window.dispatchEvent(new Event(AVISO));
}

function useSeccionAbierta(id: string) {
  const usuario = useSession((s) => s.user?.id) ?? "anonimo";
  // El texto guardado es el «estado»: así todas las copias de la columna (fija y desplegable) se mantienen iguales.
  const guardado = useSyncExternalStore(
    alSuscribir,
    () => {
      try {
        return localStorage.getItem(CLAVE(usuario)) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  const cerradas = (() => {
    try {
      return JSON.parse(guardado) as string[];
    } catch {
      return [];
    }
  })();
  const abierta = !cerradas.includes(id);
  const alternar = () => {
    const siguientes = new Set(cerradas);
    if (abierta) siguientes.add(id);
    else siguientes.delete(id);
    try {
      localStorage.setItem(CLAVE(usuario), JSON.stringify([...siguientes]));
    } catch {
      /* sin almacenamiento: no se recuerda */
    }
    window.dispatchEvent(new Event(AVISO));
  };
  return { abierta, alternar };
}

/**
 * Una sección de la columna de filtros: título pequeño que abre y cierra la sección (empieza abierta y se recuerda por
 * persona), con «Quitar» cuando hay algo marcado y, si está cerrada, cuántos hay marcados dentro.
 */
export function Seccion({ id, titulo, marcadas = 0, onQuitar, children }: { id: string; titulo: string; marcadas?: number; onQuitar?: () => void; children: ReactNode }) {
  const { abierta, alternar } = useSeccionAbierta(id);
  return (
    <section aria-label={titulo} className="mt-1 border-t border-border pt-1">
      <div className="flex items-center gap-1 pr-1">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={abierta}
            onClick={alternar}
            className="flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-left text-[11px] font-semibold tracking-wide text-muted uppercase transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
          >
            <span className="truncate">{titulo}</span>
            {!abierta && marcadas > 0 ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] leading-none font-bold text-white normal-case">{marcadas}</span> : null}
            <ChevronDown aria-hidden className={cn("ml-auto size-4 shrink-0 transition-transform", !abierta && "-rotate-90")} />
          </button>
        </h2>
        {abierta && marcadas > 0 && onQuitar ? (
          <button type="button" onClick={onQuitar} className="cursor-pointer text-[11.5px] font-semibold text-brand hover:underline">
            Quitar
          </button>
        ) : null}
      </div>
      {abierta ? children : null}
    </section>
  );
}
