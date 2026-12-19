"use client";

import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { ayudaService } from "../api/ayuda.service";

export function useVideosDeCapacitacion() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ayuda-videos", acc], queryFn: ayudaService.videos, enabled: !!acc, staleTime: 5 * 60_000 });
}

export function useVideosVistos() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ayuda-vistos", acc], queryFn: ayudaService.vistos, enabled: !!acc, select: (r) => new Set(r.ids) });
}

/** Marca o desmarca un video. La marca se ve al instante y se deshace sola si el servidor falla. */
export function useMarcarVisto() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const clave = ["ayuda-vistos", acc];
  return useMutation({
    mutationFn: ({ id, visto }: { id: string; visto: boolean }) => (visto ? ayudaService.marcar(id) : ayudaService.desmarcar(id)),
    onMutate: async ({ id, visto }) => {
      await qc.cancelQueries({ queryKey: clave });
      const antes = qc.getQueryData<{ ids: string[] }>(clave);
      const otros = (antes?.ids ?? []).filter((x) => x !== id);
      qc.setQueryData(clave, { ids: visto ? [...otros, id] : otros });
      return { antes };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx?.antes) qc.setQueryData(clave, ctx.antes);
      toast.error(e.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: clave }),
  });
}

/** C2 · La lista «Primeros pasos» del Resumen. Se vuelve a pedir al volver a la pantalla, para que cada paso se marque solo. */
export function usePrimerosPasos(enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["primeros-pasos", acc], queryFn: ayudaService.primerosPasos, enabled: !!acc && enabled, staleTime: 15_000, refetchOnWindowFocus: true, retry: false });
}

/** C2 · Abrir la pantalla de IA cumple «revisar la IA» y «conocer a Redzy». Solo avisa si ese paso aún está pendiente. */
export function useMarcarIaRevisada() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data } = usePrimerosPasos();
  const pendiente = !!data?.visible && data.pasos.some((p) => p.id === "ia" && !p.hecho);
  const m = useMutation({ mutationFn: ayudaService.iaRevisada, onSettled: () => qc.invalidateQueries({ queryKey: ["primeros-pasos", acc] }) });
  // Un solo intento por pantalla: si el servidor falla, no se repite sin fin (cada intento vuelve a pedir la lista).
  const intentado = useRef(false);
  const marcar = () => {
    if (intentado.current) return;
    intentado.current = true;
    m.mutate();
  };
  return { pendiente, marcar, enCurso: m.isPending };
}
