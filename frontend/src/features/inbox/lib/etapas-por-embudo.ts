import type { Opportunity, Pipeline, Stage } from "@/features/pipeline/types";

export type EstadoEtapa = "hecha" | "actual" | "pendiente";

export interface EmbudoDeLaPersona {
  pipeline: Pipeline;
  opportunity: Opportunity;
  etapas: { stage: Stage; estado: EstadoEtapa }[];
}

const abierta = (o: Opportunity) => (o.stage?.kind ?? "OPEN") === "OPEN";

/** Dentro de un mismo embudo manda la oportunidad abierta; si no hay, la tocada más recientemente. */
function laQueCuenta(delEmbudo: Opportunity[]): Opportunity {
  const abiertas = delEmbudo.filter(abierta);
  const lista = abiertas.length ? abiertas : delEmbudo;
  return lista.reduce((a, b) => (new Date(b.updatedAt).getTime() > new Date(a.updatedAt).getTime() ? b : a));
}

/**
 * Los embudos en los que está la persona, en el orden de la cuenta, cada uno con sus etapas marcadas:
 * las anteriores a la actual son «hecha», la suya es «actual» y el resto «pendiente».
 */
export function embudosDeLaPersona(opportunities: Opportunity[], pipelines: Pipeline[]): EmbudoDeLaPersona[] {
  const resultado: EmbudoDeLaPersona[] = [];
  for (const pipeline of pipelines) {
    const delEmbudo = opportunities.filter((o) => o.pipelineId === pipeline.id);
    if (!delEmbudo.length) continue;
    const opportunity = laQueCuenta(delEmbudo);
    const ordenadas = [...pipeline.stages].sort((a, b) => a.position - b.position);
    const posActual = ordenadas.findIndex((s) => s.id === opportunity.stageId);
    resultado.push({
      pipeline,
      opportunity,
      etapas: ordenadas.map((stage, i) => ({ stage, estado: i < posActual ? "hecha" : i === posActual ? "actual" : "pendiente" })),
    });
  }
  return resultado;
}

/** Embudos a los que se puede añadir a la persona: los que tienen etapas y donde no está abierta. */
export function embudosParaAnadir(opportunities: Opportunity[], pipelines: Pipeline[]): Pipeline[] {
  return pipelines.filter((p) => p.stages.length > 0 && !opportunities.some((o) => o.pipelineId === p.id && abierta(o)));
}
