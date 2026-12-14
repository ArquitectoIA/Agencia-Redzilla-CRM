"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { CloseDealDialog } from "@/features/pipeline/components/close-deal-dialog";
import { pipelineKeys, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { pipelineService } from "@/features/pipeline/api/pipeline.service";
import type { MoveInput, Opportunity, Stage } from "@/features/pipeline/types";
import { contactKeys } from "../hooks/use-contacts";
import { PasoAPaso } from "./paso-a-paso";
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
    onSuccess: (_, v) => {
      const destino = embudos?.flatMap((p) => p.stages).find((s) => s.id === v.stageId);
      // Arriba, para no tapar la barra inferior del celular; el círculo no lleva nombre y así se confirma a dónde fue.
      if (destino) toast.success(`Movido a ${destino.name}`, { position: "top-center" });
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
                {oportunidades.length > 1 && embudo ? <p className="mb-1 text-center text-[12px] font-semibold text-muted con-nombres:hidden">{embudo.name}</p> : null}
                <PasoAPaso
                  etiqueta={`Etapas de ${embudo?.name ?? "el embudo"}`}
                  pasos={recorrido.map((s, i) => ({ id: s.id, nombre: s.name, hecha: !enPerdida && i < actual, actual: !enPerdida && i === actual, lineaLlena: !enPerdida && i <= actual }))}
                  lleva={llevaTiempo(o.stageEnteredAt, ahora)}
                  onElegir={(id) => elegir(recorrido.find((s) => s.id === id)!)}
                  deshabilitado={!puedeEditar}
                  ocupado={mover.isPending}
                  moviendo={mover.isPending && mover.variables?.id === o.id ? mover.variables.stageId : undefined}
                  animado
                />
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
