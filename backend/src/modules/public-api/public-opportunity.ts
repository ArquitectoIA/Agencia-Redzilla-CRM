/** Forma mínima de lo que se lee de una oportunidad; acepta el modelo completo sin depender de él. */
export interface OpportunitySource {
  id: string;
  personId: string;
  conversationId: string | null;
  pipelineId: string;
  title: string;
  /** Decimal de Prisma o número. */
  value: number | { toNumber(): number };
  currency: string;
  stageEnteredAt: Date;
  closedAt: Date | null;
  lostReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  stage: { id: string; name: string; kind: string };
}

export interface PublicOpportunity {
  id: string;
  personId: string;
  conversationId: string | null;
  pipelineId: string;
  title: string;
  value: number;
  currency: string;
  stage: { id: string; name: string; kind: string };
  stageEnteredAt: Date;
  closedAt: Date | null;
  lostReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Contrato estable de /v1/opportunities. Se arma campo por campo a propósito: lo que se añada al modelo
 * interno (dueño, puntaje, atribución, nota de pérdida) no llega a la API sin decidirlo.
 */
export function toPublicOpportunity(o: OpportunitySource): PublicOpportunity {
  return {
    id: o.id,
    personId: o.personId,
    conversationId: o.conversationId,
    pipelineId: o.pipelineId,
    title: o.title,
    value: typeof o.value === 'number' ? o.value : o.value.toNumber(),
    currency: o.currency,
    stage: { id: o.stage.id, name: o.stage.name, kind: o.stage.kind },
    stageEnteredAt: o.stageEnteredAt,
    closedAt: o.closedAt,
    lostReason: o.lostReason,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}
