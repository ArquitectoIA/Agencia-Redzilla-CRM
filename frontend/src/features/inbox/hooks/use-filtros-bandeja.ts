"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { escribirFiltros, leerFiltros, VISTAS_ASESOR, VISTAS_EQUIPO } from "../lib/filters";
import type { InboxFilters, InboxView } from "../types";

/**
 * Filtros de la lista de la Bandeja, guardados en la dirección. Cambiarlos reemplaza la dirección actual (no
 * agrega una entrada al historial), así «atrás» sale de la Bandeja en vez de recorrer cada filtro probado.
 * Se usa el `history` del navegador: Next lo integra con `useSearchParams`, sin ir al servidor.
 */
export function useFiltrosBandeja() {
  const params = useSearchParams();
  const pathname = usePathname();
  const account = useActiveAccount();
  const esAsesor = account?.role === "ADVISOR";
  const permitidas = esAsesor ? VISTAS_ASESOR : VISTAS_EQUIPO;
  const porDefecto: InboxView = esAsesor ? "mine" : "unanswered";

  const filtros = useMemo(() => leerFiltros(params, porDefecto, permitidas), [params, porDefecto, permitidas]);
  /** Cadena de consulta actual (sin «?»): se agrega a los enlaces para no perder la vista al abrir un chat. */
  const consulta = useMemo(() => escribirFiltros(filtros, porDefecto), [filtros, porDefecto]);

  const cambiar = useCallback(
    (cambios: Partial<InboxFilters>) => {
      const siguiente = escribirFiltros({ ...filtros, ...cambios }, porDefecto);
      window.history.replaceState(null, "", siguiente ? `${pathname}?${siguiente}` : pathname);
    },
    [filtros, porDefecto, pathname],
  );

  /** Reemplaza todos los filtros por los de una cadena de consulta guardada (sin «?»). */
  const aplicar = useCallback(
    (guardada: string) => {
      window.history.replaceState(null, "", guardada ? `${pathname}?${guardada}` : pathname);
    },
    [pathname],
  );

  return { filtros, consulta, cambiar, aplicar, porDefecto, permitidas, esAsesor };
}
