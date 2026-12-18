"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/client";
import { redzyService } from "../api/redzy.service";

export const CLAVE_ACCIONES = ["redzy", "acciones"] as const;

/** «Lo que hizo Redzy»: las acciones de la cuenta con quién las aprobó. Solo se pide cuando la lista está a la vista. */
export function useAccionesDeRedzy(activo: boolean) {
  return useQuery({ queryKey: CLAVE_ACCIONES, queryFn: redzyService.acciones, enabled: activo, staleTime: 15_000 });
}

/** Deshace una acción. Avisa lo que pasó con las palabras del servidor y refresca la lista y las pantallas que cambian. */
export function useDeshacerAccion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => redzyService.deshacer(id),
    onSuccess: (r) => {
      toast.success(r.message);
      void qc.invalidateQueries();
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "No se pudo deshacer. Intenta de nuevo.");
      void qc.invalidateQueries({ queryKey: CLAVE_ACCIONES });
    },
  });
}
