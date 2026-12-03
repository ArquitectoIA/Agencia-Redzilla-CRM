/**
 * Plazo para resolver un chat (política opcional de la cuenta): desde que se abrió hasta las horas configuradas.
 * Es independiente de los plazos para responder, que corren aparte (primera respuesta y siguientes).
 */
export function resolutionDueAt(createdAt: Date, hours: number | null | undefined, status: 'BOT' | 'OPEN' | 'RESOLVED'): Date | null {
  if (!hours || status === 'RESOLVED') return null;
  return new Date(createdAt.getTime() + hours * 3_600_000);
}
