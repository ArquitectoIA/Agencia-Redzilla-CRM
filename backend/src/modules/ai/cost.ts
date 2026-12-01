export interface ModelPrice {
  inputPerMTok: number;
  outputPerMTok: number;
  cachedPerMTok: number;
}

/**
 * Costo en USD de una llamada. Los tokens en caché se cobran a su tarifa y no
 * se vuelven a cobrar como entrada normal.
 */
export function computeCostUsd(
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number },
  price: ModelPrice | null | undefined,
): number {
  if (!price) return 0;
  const cost =
    (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok + usage.cachedTokens * price.cachedPerMTok) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
