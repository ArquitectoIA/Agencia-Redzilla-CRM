"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { create } from "zustand";
import { ApiError } from "@/lib/api/client";
import { redzyService } from "../api/redzy.service";

export const CLAVE_ACCIONES = ["redzy", "acciones"] as const;

/** Las acciones que ya se deshicieron en esta sesión, desde el aviso o desde la lista: así el aviso no vuelve a ofrecer lo ya deshecho. */
export const useDeshechas = create<{ ids: string[]; marcar: (id: string) => void }>((set) => ({
  ids: [],
  marcar: (id) => set((s) => (s.ids.includes(id) ? s : { ids: [...s.ids, id] })),
}));

/** «Lo que hizo Redzy»: las acciones de la cuenta con quién las aprobó. Solo se pide cuando la lista está a la vista. */
export function useAccionesDeRedzy(activo: boolean) {
  return useQuery({ queryKey: CLAVE_ACCIONES, queryFn: redzyService.acciones, enabled: activo, staleTime: 15_000 });
}

/** Deshace una acción. Avisa lo que pasó con las palabras del servidor y refresca la lista y las pantallas que cambian. */
export function useDeshacerAccion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => redzyService.deshacer(id),
    onSuccess: (r, id) => {
      useDeshechas.getState().marcar(id);
      toast.success(r.message);
      void qc.invalidateQueries();
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "No se pudo deshacer. Intenta de nuevo.");
      void qc.invalidateQueries({ queryKey: CLAVE_ACCIONES });
    },
  });
}
