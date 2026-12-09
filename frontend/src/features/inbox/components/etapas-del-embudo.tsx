"use client";

import { useState } from "react";
import { Check, Plus, Trophy, XCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { CloseDealDialog } from "@/features/pipeline/components/close-deal-dialog";
import { useMoveOpportunity, usePipelineMutations, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import type { Opportunity } from "@/features/pipeline/types";
import { formatMoney, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { embudosDeLaPersona, embudosParaAnadir, type EmbudoDeLaPersona } from "../lib/etapas-por-embudo";

interface Props {
  personId: string;
  conversationId: string;
  /** Nombre con el que se crea la oportunidad al añadir a la persona a otro embudo. */
  nombre: string;
  opportunities: Opportunity[];
  score?: number | null;
  readOnly: boolean;
}

/**
 * «Etapa del pipeline»: un bloque por cada embudo en el que está la persona, con sus etapas en vertical
 * (hechas, la actual y las que faltan). Se cambia de etapa pulsando una; Ganado y Perdido piden sus datos.
 */
export function EtapasDelEmbudo({ personId, conversationId, nombre, opportunities, score, readOnly }: Props) {
  const account = useActiveAccount();
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const { data: pipelines } = usePipelines();
  const { create } = usePipelineMutations();
  const move = useMoveOpportunity({});
  const [closing, setClosing] = useState<{ kind: "WON" | "LOST"; opportunityId: string } | null>(null);

  const embudos = embudosDeLaPersona(opportunities, pipelines ?? []);
  const paraAnadir = embudosParaAnadir(opportunities, pipelines ?? []);
  const cerrando = closing ? embudos.find((e) => e.opportunity.id === closing.opportunityId) : undefined;

  function moverA(opportunityId: string, stageId: string, extra?: { value?: number; lostReason?: string; lostNote?: string }) {
    move.mutate(
      { id: opportunityId, stageId, ...extra },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: ["contacts", acc] });
          setClosing(null);
          if (extra?.value) toast.success("Venta registrada 🎉", { description: "Se reportará a los anuncios cuando el pago quede confirmado." });
        },
      },
    );
  }

  function elegirEtapa(e: EmbudoDeLaPersona, stageId: string) {
    const destino = e.pipeline.stages.find((s) => s.id === stageId);
    if (!destino || destino.id === e.opportunity.stageId) return;
    if (destino.kind === "WON" || destino.kind === "LOST") setClosing({ kind: destino.kind, opportunityId: e.opportunity.id });
    else moverA(e.opportunity.id, stageId);
  }

  function anadirA(pipelineId: string) {
    create.mutate(
      { personId, title: nombre, pipelineId, conversationId },
      { onSuccess: () => qc.invalidateQueries({ queryKey: ["contacts", acc] }) },
    );
  }

  return (
    <div className="space-y-4">
      {embudos.length === 0 ? <p className="text-[13px] text-muted">Todavía no está en ningún embudo.</p> : null}

      {embudos.map((e) => {
        const o = e.opportunity;
        const abierta = (o.stage?.kind ?? "OPEN") === "OPEN";
        const puedeMover = !readOnly && abierta;
        return (
          <section key={e.pipeline.id} aria-label={`Embudo ${e.pipeline.name}`} className="space-y-2.5 border-t border-border pt-3 first:border-t-0 first:pt-0">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="truncate text-[11px] font-semibold tracking-wide text-muted uppercase">{e.pipeline.name}</h3>
              <span className="font-display text-sm font-bold tabular">{formatMoney(o.value, account?.currency)}</span>
            </div>

            <ol aria-label={`Etapas de ${e.pipeline.name}`}>
              {e.etapas.map(({ stage, estado }, i) => {
                const ultima = i === e.etapas.length - 1;
                const contenido = (
                  <>
                    <span className="relative flex flex-col items-center">
                      <span
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border-2 transition",
                          estado === "pendiente" ? "border-border bg-surface" : "border-brand bg-brand text-white",
                          estado === "actual" && "ring-4 ring-brand/20",
                        )}
                      >
                        {estado === "hecha" ? <Check className="size-3" strokeWidth={3} /> : null}
                      </span>
                      {!ultima ? <span className={cn("my-0.5 h-5 w-0.5", estado === "hecha" ? "bg-brand" : "bg-border")} /> : null}
                    </span>
                    <span className={cn("pt-px text-[13.5px]", estado === "actual" ? "font-semibold text-foreground" : estado === "hecha" ? "text-foreground" : "text-muted")}>{stage.name}</span>
                  </>
                );
                return (
                  <li key={stage.id} aria-current={estado === "actual" ? "step" : undefined}>
                    {puedeMover ? (
                      <button type="button" onClick={() => elegirEtapa(e, stage.id)} disabled={move.isPending} className="flex w-full items-start gap-2.5 rounded-md text-left hover:bg-foreground/5 focus-visible:outline-2" aria-label={estado === "actual" ? `${stage.name}, etapa actual` : `Pasar a ${stage.name}`}>
                        {contenido}
                      </button>
                    ) : (
                      <div className="flex items-start gap-2.5">{contenido}</div>
                    )}
                  </li>
                );
              })}
            </ol>

            <p className="text-[12px] text-muted">
              {score != null ? (
                <>
                  Puntaje <b className="text-foreground">{score}</b>/100 ·{" "}
                </>
              ) : null}
              {timeAgo(o.stageEnteredAt)} en la etapa
            </p>

            {abierta && !readOnly ? (
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="primary" onClick={() => setClosing({ kind: "WON", opportunityId: o.id })}>
                  <Trophy /> Ganado
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setClosing({ kind: "LOST", opportunityId: o.id })}>
                  <XCircle /> Perdido
                </Button>
              </div>
            ) : !abierta && o.stage ? (
              <Badge tone={o.stage.kind === "WON" ? "success" : "danger"}>{o.stage.name}</Badge>
            ) : null}
          </section>
        );
      })}

      {!readOnly && paraAnadir.length > 0 ? (
        <div className="space-y-1.5 border-t border-border pt-3 first:border-t-0 first:pt-0">
          <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{embudos.length ? "Añadir a otro embudo" : "Añadir a un embudo"}</p>
          <div className="flex flex-wrap gap-2">
            {paraAnadir.map((p) => (
              <Button key={p.id} size="sm" variant="secondary" loading={create.isPending && create.variables?.pipelineId === p.id} disabled={create.isPending} onClick={() => anadirA(p.id)}>
                <Plus /> {p.name}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {closing && cerrando ? (
        <CloseDealDialog
          open
          onOpenChange={(v) => !v && setClosing(null)}
          kind={closing.kind}
          initialValue={cerrando.opportunity.value}
          loading={move.isPending}
          onConfirm={(v) => {
            const destino = cerrando.pipeline.stages.find((s) => s.kind === closing.kind);
            if (destino) moverA(cerrando.opportunity.id, destino.id, v);
          }}
        />
      ) : null}
    </div>
  );
}
