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
  // Al entrar: el equipo ve todo («Todas», arriba del todo en los filtros); el asesor, lo suyo (no tiene «Todas»).
  const porDefecto: InboxView = esAsesor ? "mine" : "all";

  const filtros = useMemo(() => leerFiltros(params, porDefecto, permitidas), [params, porDefecto, permitidas]);
  /** Cadena de consulta actual (sin «?»): se agrega a los enlaces para no perder la vista al abrir un chat. */
  const consulta = useMemo(() => escribirFiltros(filtros, porDefecto), [filtros, porDefecto]);

  /**
   * Cambia filtros. Parte siempre de la dirección *de ese momento* (no de lo último que pintó React): si se marcan dos
   * casillas seguidas muy rápido, la segunda no pisa a la primera. Acepta los cambios, o una función que los calcula
   * a partir de los filtros actuales (para marcar y desmarcar en una lista).
   */
  const cambiar = useCallback(
    (cambios: Partial<InboxFilters> | ((actuales: InboxFilters) => Partial<InboxFilters>)) => {
      const actuales = leerFiltros(new URLSearchParams(window.location.search), porDefecto, permitidas);
      const siguiente = escribirFiltros({ ...actuales, ...(typeof cambios === "function" ? cambios(actuales) : cambios) }, porDefecto);
      window.history.replaceState(null, "", siguiente ? `${pathname}?${siguiente}` : pathname);
    },
    [porDefecto, permitidas, pathname],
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
