"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { pipelineService } from "../api/pipeline.service";
import type { Board, BoardQuery, MoveInput, Pipeline } from "../types";

export const pipelineKeys = {
  all: (acc: string | null) => ["pipeline", acc] as const,
  board: (acc: string | null, q: object) => ["pipeline", acc, "board", q] as const,
  pipelines: (acc: string | null) => ["pipeline", acc, "pipelines"] as const,
  lostReasons: (acc: string | null) => ["pipeline", acc, "lost-reasons"] as const,
};

export function useBoard(q: BoardQuery) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: pipelineKeys.board(acc, q), queryFn: () => pipelineService.board(q), enabled: !!acc && !!q.pipelineId });
}

export function usePipelines() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: pipelineKeys.pipelines(acc), queryFn: pipelineService.pipelines, enabled: !!acc, staleTime: 60_000 });
}

export function useLostReasons() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: pipelineKeys.lostReasons(acc), queryFn: pipelineService.lostReasons, enabled: !!acc, staleTime: 5 * 60_000 });
}

/** Mover tarjeta con actualización optimista en el tablero (manipulación directa). */
export function useMoveOpportunity(boardQuery: object) {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const key = pipelineKeys.board(acc, boardQuery);
  return useMutation({
    mutationFn: (v: { id: string } & MoveInput) => pipelineService.move(v.id, v),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Board>(key);
      if (previous) {
        const card = previous.columns.flatMap((c) => c.cards).find((c) => c.id === v.id);
        if (card) {
          const moved = { ...card, stageId: v.stageId, value: v.value ?? card.value, daysInStage: 0, isStale: false };
          qc.setQueryData<Board>(key, {
            ...previous,
            columns: previous.columns.map((col) => {
              const cards = col.cards.filter((c) => c.id !== v.id);
              if (col.stage.id === v.stageId) cards.unshift(moved);
              const total = cards.reduce((s, c) => s + c.value, 0);
              return { ...col, cards, count: cards.length, total, expected: Math.round((total * col.stage.probability) / 100) };
            }),
          });
        }
      }
      return { previous };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(e.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: pipelineKeys.all(acc) }),
  });
}

export function usePipelineMutations() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: pipelineKeys.all(acc) });
  return {
    create: useMutation({
      mutationFn: pipelineService.create,
      onSuccess: () => {
        refresh();
        toast.success("Oportunidad creada");
      },
      onError: (e) => toast.error(e.message),
    }),
    update: useMutation({ mutationFn: (v: { id: string; title?: string; value?: number; ownerId?: string | null }) => pipelineService.update(v.id, v), onSuccess: refresh }),
    createPipeline: useMutation({
      mutationFn: pipelineService.createPipeline,
      onSuccess: () => {
        refresh();
        toast.success("Embudo creado");
      },
      onError: (e) => toast.error(e.message),
    }),
    updatePipeline: useMutation({
      mutationFn: (v: { id: string; name?: string; channelId?: string | null }) => pipelineService.updatePipeline(v.id, { name: v.name, channelId: v.channelId }),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    // El orden se ve al instante y se guarda; si el servidor falla, vuelve como estaba.
    reorderPipelines: useMutation({
      mutationFn: pipelineService.reorderPipelines,
      onMutate: async (ids: string[]) => {
        const key = pipelineKeys.pipelines(acc);
        await qc.cancelQueries({ queryKey: key });
        const previo = qc.getQueryData<Pipeline[]>(key);
        if (previo) qc.setQueryData<Pipeline[]>(key, ids.map((id) => previo.find((p) => p.id === id)).filter((p): p is Pipeline => !!p));
        return { previo };
      },
      onError: (e, _ids, ctx) => {
        if (ctx?.previo) qc.setQueryData(pipelineKeys.pipelines(acc), ctx.previo);
        toast.error(e.message);
      },
      onSettled: refresh,
    }),
    addContacts: useMutation({
      mutationFn: (v: { pipelineId: string; personIds: string[]; stageId?: string }) => pipelineService.addContacts(v.pipelineId, v.personIds, v.stageId),
      onSuccess: (r) => {
        refresh();
        if (r.sinLinea) toast.warning(`${r.sinLinea === 1 ? "1 contacto no se agregó" : `${r.sinLinea} contactos no se agregaron`}`, { description: "Este embudo es de un número y solo recibe a quienes han escrito desde él." });
        if (r.added || !r.sinLinea) toast.success(r.added === 1 ? "Contacto agregado al embudo" : `${r.added} contactos agregados al embudo`, r.skipped ? { description: `${r.skipped} ya estaba(n) en el embudo.` } : undefined);
      },
      onError: (e) => toast.error(e.message),
    }),
    addStage: useMutation({
      mutationFn: (v: { pipelineId: string; name: string; probability?: number; kind?: "OPEN" | "WON" | "LOST" | "FREE"; color?: string }) => pipelineService.addStage(v.pipelineId, v.name, v.probability, v.kind, v.color),
      onSuccess: () => {
        refresh();
        toast.success("Columna agregada");
      },
      onError: (e) => toast.error(e.message),
    }),
    renameStage: useMutation({
      mutationFn: (v: { stageId: string; name?: string; color?: string; probability?: number }) => pipelineService.renameStage(v.stageId, { name: v.name, color: v.color, probability: v.probability }),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    // Las columnas cambian de sitio al instante en el tablero; si el servidor falla, vuelven.
    reorderStages: useMutation({
      mutationFn: (v: { pipelineId: string; ids: string[] }) => pipelineService.reorderStages(v.pipelineId, v.ids),
      onMutate: async (v) => {
        const clave = ["pipeline", acc, "board"];
        await qc.cancelQueries({ queryKey: clave });
        const previos = qc.getQueriesData<Board>({ queryKey: clave });
        qc.setQueriesData<Board>({ queryKey: clave }, (b) => (b ? { ...b, columns: v.ids.map((id) => b.columns.find((c) => c.stage.id === id)).filter((c): c is Board["columns"][number] => !!c) } : b));
        return { previos };
      },
      onError: (e, _v, ctx) => {
        for (const [k, d] of ctx?.previos ?? []) qc.setQueryData(k, d);
        toast.error(e.message);
      },
      onSettled: refresh,
    }),
    moveMany: useMutation({
      mutationFn: (v: { ids: string[]; toStageId: string }) => pipelineService.moveMany(v.ids, v.toStageId),
      onSuccess: (r) => {
        refresh();
        toast.success(r.moved === 1 ? "1 contacto movido" : `${r.moved} contactos movidos`);
      },
      onError: (e) => toast.error(e.message),
    }),
    moveAllFromStage: useMutation({
      mutationFn: (v: { stageId: string; toStageId: string; opportunityIds?: string[] }) => pipelineService.moveAllFromStage(v.stageId, v.toStageId, v.opportunityIds),
      onSuccess: (r) => {
        refresh();
        toast.success(r.moved === 1 ? "1 contacto movido" : `${r.moved} contactos movidos`);
      },
      onError: (e) => toast.error(e.message),
    }),
    deleteStage: useMutation({
      mutationFn: (v: { stageId: string; moveTo?: string }) => pipelineService.deleteStage(v.stageId, v.moveTo),
      onSuccess: () => {
        refresh();
        toast.success("Columna eliminada");
      },
      onError: (e) => toast.error(e.message),
    }),
    removeOpportunity: useMutation({
      mutationFn: pipelineService.removeOpportunity,
      onSuccess: () => {
        refresh();
        toast.success("Contacto quitado del embudo");
      },
      onError: (e) => toast.error(e.message),
    }),
    deletePipeline: useMutation({
      mutationFn: pipelineService.deletePipeline,
      onSuccess: () => {
        refresh();
        toast.success("Embudo borrado");
      },
      onError: (e) => toast.error(e.message),
    }),
    saveStages: useMutation({
      mutationFn: (v: { pipelineId: string; stages: Parameters<typeof pipelineService.saveStages>[1] }) => pipelineService.saveStages(v.pipelineId, v.stages),
      onSuccess: () => {
        refresh();
        toast.success("Etapas guardadas");
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}
