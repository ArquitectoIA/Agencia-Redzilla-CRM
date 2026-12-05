/**
 * Cupo diario de la cuenta de WhatsApp (spec difusiones D25, D26, D45).
 * Las difusiones usan como mucho el 90 % del cupo: el 10 % restante queda para el chat de los asesores.
 */

/** Lo máximo que las difusiones pueden gastar en 24 horas con este cupo. */
export function broadcastDailyAllowance(limit: number): number {
  return Math.max(0, Math.floor((limit * 9) / 10));
}

/**
 * Destinatarios que una difusión puede tomar ahora.
 * Respeta dos topes: su 90 % y el cupo total, contando todo lo enviado con plantilla (chat incluido).
 */
export function available(input: { limit: number; broadcastRecipients24h: number; allTemplateRecipients24h: number }): number {
  // Un dato que falta, no es número o es negativo no abre cupo.
  const values = [input.limit, input.broadcastRecipients24h, input.allTemplateRecipients24h];
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)) return 0;
  const fromAllowance = broadcastDailyAllowance(input.limit) - input.broadcastRecipients24h;
  const fromLimit = input.limit - input.allTemplateRecipients24h;
  return Math.max(0, Math.floor(Math.min(fromAllowance, fromLimit)));
}
