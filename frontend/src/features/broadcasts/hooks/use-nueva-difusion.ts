"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "@/features/auth/store/session.store";
import { broadcastsService } from "../api/broadcasts.service";
import { broadcastsKeys } from "../lib/live";
import type { Broadcast, DefinicionDeDifusion, EnvioDeDifusion } from "../types";

/** Espera corta antes de preguntarle al servidor: marcar varios filtros seguidos hace una sola pregunta. */
export const ESPERA_VISTA_PREVIA_MS = 400;

function useRetrasado<T>(valor: T, ms: number): T {
  const [retrasado, setRetrasado] = useState(valor);
  useEffect(() => {
    const espera = setTimeout(() => setRetrasado(valor), ms);
    return () => clearTimeout(espera);
  }, [valor, ms]);
  return retrasado;
}

/**
 * Cuántos reciben y cuántos quedan fuera (`POST /api/broadcasts/preview`, que no escribe nada). `listo`: la respuesta
 * corresponde a lo que hay en pantalla ahora (no a una versión anterior ni a una pregunta en camino).
 */
export function useVistaPrevia(definicion: DefinicionDeDifusion | null, activa: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  const firma = useMemo(() => (definicion ? JSON.stringify(definicion) : ""), [definicion]);
  const firmaEnEspera = useRetrasado(firma, ESPERA_VISTA_PREVIA_MS);
  const q = useQuery({
    queryKey: [...broadcastsKeys.all(acc), "preview", firmaEnEspera],
    queryFn: () => broadcastsService.preview(JSON.parse(firmaEnEspera) as DefinicionDeDifusion),
    enabled: !!acc && activa && !!firma && !!firmaEnEspera,
    retry: false,
    staleTime: 0,
    gcTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
  const alDia = !!firma && firma === firmaEnEspera;
  return {
    data: alDia ? q.data : undefined,
    error: alDia ? q.error : null,
    /** Hay una respuesta que corresponde a lo que se ve. */
    listo: alDia && q.isSuccess && !q.isPlaceholderData && !q.isFetching,
    calculando: !!firma && (!alDia || q.isFetching || q.isPlaceholderData) && !q.error,
    reintentar: () => q.refetch(),
  };
}

/** Crear = enviar ahora (sin `at`) o programar (con `at`). Al terminar, la nueva queda arriba de la lista. */
export function useCrearDifusion() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  return useMutation({
    mutationFn: (envio: EnvioDeDifusion) => broadcastsService.create(envio),
    onSuccess: (nueva) => {
      qc.setQueryData<Broadcast[]>(broadcastsKeys.list(acc), (old) => (old ? [nueva, ...old.filter((b) => b.id !== nueva.id)] : old));
      void qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) });
    },
  });
}
