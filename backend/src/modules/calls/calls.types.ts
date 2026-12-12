import type { CallEvent } from '../channels/adapters/whatsapp-llamadas.js';

/** Cola de los avisos de llamada que manda Meta (connect, terminate) y del cierre por falta de respuesta. */
export const CALLS_QUEUE = 'call-events';

/** Un aviso de Meta, o el cierre programado de una llamada que nadie contestó. */
export type CallJob = { event: CallEvent } | { vence: { accountId: string; callId: string } };

/** BullMQ no admite «:» en un id propio: el mismo aviso de Meta siempre produce el mismo id. */
export const jobIdDeLlamada = (event: CallEvent): string => `call_${event.callId}_${event.tipo}`;

/** Cuánto espera el CRM antes de dar una llamada por no atendida si Meta no avisa (Meta da 30 a 60 segundos). */
export const ESPERA_DE_LLAMADA_MS = 75_000;
