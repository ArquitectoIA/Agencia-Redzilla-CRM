/** Forma mínima de lo que se lee de una oportunidad; acepta el modelo completo sin depender de él. */
export interface OpportunitySource {
  id: string;
  personId: string;
  conversationId: string | null;
  pipelineId: string;
  ownerId: string | null;
  title: string;
  /** Decimal de Prisma o número. */
  value: number | { toNumber(): number };
  currency: string;
  stageEnteredAt: Date;
  closedAt: Date | null;
  lostReason: string | null;
  /** JSON libre de la base: se filtra con `toPublicAttribution`. */
  attribution: unknown;
  createdAt: Date;
  updatedAt: Date;
  stage: { id: string; name: string; kind: string };
}

export type PublicAttribution = Partial<Record<(typeof ATTRIBUTION_KEYS)[number], string | number>>;

export interface PublicOpportunity {
  id: string;
  personId: string;
  conversationId: string | null;
  pipelineId: string;
  ownerId: string | null;
  title: string;
  value: number;
  currency: string;
  stage: { id: string; name: string; kind: string };
  stageEnteredAt: Date;
  closedAt: Date | null;
  lostReason: string | null;
  attribution: PublicAttribution | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Claves de atribución que salen por la API. Una clave nueva no llega al tercero sin añadirla aquí. */
export const ATTRIBUTION_KEYS = ['ctwa_clid', 'ad_id', 'headline', 'gclid', 'visit_id'] as const;

const MAX_ATTRIBUTION_TEXT = 500;

/**
 * La atribución es un JSON libre al que otros procesos pueden añadir claves: se devuelve solo la lista
 * cerrada de claves conocidas y solo con valor de texto o número. Si no queda ninguna, `null`.
 */
export function toPublicAttribution(raw: unknown): PublicAttribution | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const out: PublicAttribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    if (!Object.hasOwn(source, key)) continue; // solo propias, nunca heredadas del prototipo
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'string') {
      const text = value.trim();
      if (text && text.length <= MAX_ATTRIBUTION_TEXT) out[key] = text;
    }
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Contrato estable de /v1/opportunities. Se arma campo por campo a propósito: lo que se añada al modelo
 * interno (puntaje, nota de pérdida) no llega a la API sin decidirlo.
 */
export function toPublicOpportunity(o: OpportunitySource): PublicOpportunity {
  return {
    id: o.id,
    personId: o.personId,
    conversationId: o.conversationId,
    pipelineId: o.pipelineId,
    ownerId: o.ownerId,
    title: o.title,
    value: typeof o.value === 'number' ? o.value : o.value.toNumber(),
    currency: o.currency,
    stage: { id: o.stage.id, name: o.stage.name, kind: o.stage.kind },
    stageEnteredAt: o.stageEnteredAt,
    closedAt: o.closedAt,
    lostReason: o.lostReason,
    attribution: toPublicAttribution(o.attribution),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}
