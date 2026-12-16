/**
 * Contrato de eventos (sección «Modelo de identidad y contrato de eventos» del PDF).
 * Cada evento lleva event_id, tenant (accountId), occurred_at y su payload.
 */
export const DOMAIN_EVENT_PREFIX = 'domain.';

export type DomainEventType =
  | 'contact.created'
  | 'identity.linked'
  | 'identity.merged'
  | 'message.received'
  | 'message.sent'
  | 'conversation.created'
  | 'conversation.assigned'
  | 'conversation.handoff'
  | 'lead.tagged'
  | 'lead.scored'
  | 'opportunity.created'
  | 'opportunity.stage_changed'
  | 'opportunity.won'
  | 'opportunity.lost'
  | 'task.created'
  | 'task.due'
  | 'person.mentioned'
  | 'sla.breached'
  | 'call.unattended'
  | 'webhook.failing';

export interface DomainEventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  accountId: string;
  type: DomainEventType;
  occurredAt: string;
  payload: T;
}

export const onDomain = (type: DomainEventType) => `${DOMAIN_EVENT_PREFIX}${type}`;
