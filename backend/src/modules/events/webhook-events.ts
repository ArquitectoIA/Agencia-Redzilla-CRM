import type { DomainEventType } from './domain-events.js';

/**
 * Los eventos que el cliente puede elegir para sus webhooks (E3): una lista corta y fácil de entender.
 * Los demás eventos internos no salen de Redzy.
 */
export const WEBHOOK_EVENTS = [
  { type: 'message.received', label: 'Mensaje recibido', description: 'Un contacto escribe y el mensaje llega a la bandeja.' },
  { type: 'contact.created', label: 'Contacto nuevo', description: 'Se crea un contacto, a mano, por importación o porque escribió.' },
  { type: 'opportunity.stage_changed', label: 'Cambio de etapa', description: 'Una oportunidad pasa a otra etapa del embudo.' },
  { type: 'opportunity.won', label: 'Oportunidad ganada', description: 'Una oportunidad se marca como ganada.' },
  { type: 'opportunity.lost', label: 'Oportunidad perdida', description: 'Una oportunidad se marca como perdida.' },
] as const satisfies readonly { type: DomainEventType; label: string; description: string }[];

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number]['type'];

export const WEBHOOK_EVENT_TYPES = WEBHOOK_EVENTS.map((e) => e.type) as [WebhookEventType, ...WebhookEventType[]];

/** Evento de prueba que manda el botón «Probar»: no es un evento interno. */
export const WEBHOOK_TEST_EVENT = 'webhook.test';

/** Cuántos intentos fallidos seguidos hacen que el webhook se marque como «fallando». */
export const FAILING_AFTER = 5;

/** Webhooks por cuenta. */
export const MAX_WEBHOOKS = 10;

/** El registro de entregas se conserva este tiempo. */
export const DELIVERY_RETENTION_DAYS = 30;

/** Reintentos de cada entrega: 5 intentos, esperando cada vez más. */
export const WEBHOOK_JOB_OPTS = { attempts: 5, backoff: { type: 'exponential' as const, delay: 5000 } };
