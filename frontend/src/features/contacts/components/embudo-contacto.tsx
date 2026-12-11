"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { CloseDealDialog } from "@/features/pipeline/components/close-deal-dialog";
import { pipelineKeys, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { pipelineService } from "@/features/pipeline/api/pipeline.service";
import type { MoveInput, Opportunity, Stage } from "@/features/pipeline/types";
import { cn } from "@/lib/utils";
import { contactKeys } from "../hooks/use-contacts";
import { ProgresoCliente, llevaTiempo } from "./progreso-cliente";
import type { Person } from "../types";

/**
 * El paso a paso del contacto: sus etapas son las del embudo en el que está (una fila por embudo). Las ya recorridas van llenas,
 * la actual resaltada con cuánto lleva ahí; quien puede editar toca una etapa para mover al contacto. Ganado y Perdido piden
 * confirmar (valor o motivo), igual que en el tablero.
 */
export function EmbudoContacto({ person, oportunidades, puedeEditar, ahora }: { person: Person; oportunidades: Opportunity[]; puedeEditar: boolean; ahora: number }) {
  const { data: embudos } = usePipelines();
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const [cierre, setCierre] = useState<{ opp: Opportunity; stage: Stage } | null>(null);
  const mover = useMutation({
    mutationFn: (v: { id: string } & MoveInput) => pipelineService.move(v.id, v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
      qc.invalidateQueries({ queryKey: pipelineKeys.all(acc) });
      setCierre(null);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className={oportunidades.length ? "mt-5 border-t border-border pt-4" : undefined}>
      {oportunidades.length === 0 ? (
        <ProgresoCliente person={person} puedeEditar={puedeEditar} ahora={ahora} />
      ) : (
        <div className="space-y-5">
          {oportunidades.map((o) => {
            const embudo = embudos?.find((p) => p.id === o.pipelineId);
            const etapas = [...(embudo?.stages ?? (o.stage ? [o.stage] : []))].sort((a, b) => a.position - b.position);
            const recorrido = etapas.filter((s) => s.kind !== "LOST");
            const perdida = etapas.find((s) => s.kind === "LOST");
            const enPerdida = o.stage?.kind === "LOST" || (!!perdida && perdida.id === o.stageId);
            const actual = recorrido.findIndex((s) => s.id === o.stageId);
            const elegir = (s: Stage) => {
              if (s.id === o.stageId || mover.isPending) return;
              if (s.kind === "OPEN") mover.mutate({ id: o.id, stageId: s.id });
              else setCierre({ opp: o, stage: s });
            };
            return (
              <div key={o.id}>
                <ol className="scroll-brand flex items-start overflow-x-auto px-1 pt-1.5 pb-1" aria-label={`Etapas de ${embudo?.name ?? "el embudo"}`}>
                  {recorrido.map((s, i) => {
                    const hecha = !enPerdida && i < actual;
                    const esActual = !enPerdida && i === actual;
                    return (
                      <li key={s.id} className="relative flex min-w-[3.1rem] flex-1 flex-col items-center text-center @md:min-w-[5rem]">
                        {i > 0 ? <span className={cn("absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2", !enPerdida && i <= actual ? "linea-llena bg-brand" : "bg-border")} style={!enPerdida && i <= actual ? { animationDelay: `${(i - 1) * 160}ms` } : undefined} aria-hidden /> : null}
                        <button
                          type="button"
                          disabled={!puedeEditar || mover.isPending || esActual}
                          onClick={() => elegir(s)}
                          aria-current={esActual ? "step" : undefined}
                          aria-label={`${s.name}${esActual ? " (etapa actual)" : ""}`}
                          className={cn("relative z-10 grid size-7 place-items-center rounded-full border-2 text-[11px] font-bold transition", hecha || esActual ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface text-muted", esActual && "etapa-late ring-4 ring-brand/20", puedeEditar && !esActual && "cursor-pointer hover:border-brand/60")}
                        >
                          {hecha ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                        </button>
                        <span className={cn("mt-1.5 px-0.5 text-[11.5px] leading-tight break-words @md:px-1 @md:text-[12.5px]", esActual ? "font-semibold text-foreground" : "text-muted")}>{s.name}</span>
                        {esActual ? <span className="text-[11.5px] text-muted">Lleva {llevaTiempo(o.stageEnteredAt, ahora)}</span> : null}
                      </li>
                    );
                  })}
                </ol>
                {enPerdida ? (
                  <p className="mt-3 rounded-lg bg-red-500/8 px-3 py-1.5 text-center text-[12.5px] font-medium text-red-600">
                    Cliente perdido · hace {llevaTiempo(o.stageEnteredAt, ahora)}
                    {o.lostReason ? ` · ${o.lostReason}` : ""}. Toca una etapa para recuperarlo.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {cierre ? (
        <CloseDealDialog
          open
          onOpenChange={(v) => !v && setCierre(null)}
          kind={cierre.stage.kind === "WON" ? "WON" : "LOST"}
          initialValue={cierre.opp.value || undefined}
          loading={mover.isPending}
          onConfirm={(v) => mover.mutate({ id: cierre.opp.id, stageId: cierre.stage.id, ...v })}
        />
      ) : null}
    </div>
  );
}
