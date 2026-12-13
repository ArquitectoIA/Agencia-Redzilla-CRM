import type { CallEvent } from '../channels/adapters/whatsapp-llamadas.js';

/** Cola de los avisos de llamada que manda Meta (connect, terminate) y del cierre por falta de respuesta. */
export const CALLS_QUEUE = 'call-events';

/** Un aviso de Meta, o el cierre programado de una llamada que nadie contestó. */
export type CallJob = { event: CallEvent } | { vence: { accountId: string; callId: string; fase: 'sonando' | 'contestando' | 'desconexion' } };

/** BullMQ no admite «:» en un id propio: el mismo aviso de Meta siempre produce el mismo id. */
export const jobIdDeLlamada = (event: CallEvent): string => `call_${event.callId}_${event.tipo}`;

/** Cuánto espera el CRM antes de dar una llamada por no atendida si Meta no avisa (Meta da 30 a 60 segundos). */
export const ESPERA_DE_LLAMADA_MS = 75_000;

/** Cuánto espera el CRM a que el audio de quien contestó se conecte antes de soltar la llamada. */
export const ESPERA_DE_AUDIO_MS = 60_000;

/** Cuánto espera el CRM a que vuelva quien contestó antes de cortar la llamada si se le cayó la conexión. */
export const ESPERA_DE_RECONEXION_MS = 10_000;

/** Una llamada conectada que sigue así pasado este tiempo se da por colgada (Meta nunca avisó que terminó). */
export const VIDA_MAXIMA_CONECTADA_MS = 4 * 3600_000;

/** Si Meta no aceptó la respuesta y la llamada vuelve a sonar, se revisa cuando le quede de vida (75 s desde que entró), pero nunca antes de esto. */
export const RECIERRE_TRAS_FALLO_MIN_MS = 1_000;
