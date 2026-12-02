import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { PreferencesService } from './preferences.service.js';
import { PushService } from './push.service.js';

interface AssignedPayload {
  conversationId: string;
  toUserId: string | null;
}
interface SlaBreachedPayload {
  conversationId: string;
  /** El asesor que no respondió a tiempo (null si la conversación no tenía dueño). */
  userId: string | null;
}

/**
 * Convierte eventos de dominio en avisos push. Solo avisa lo que exige acción (una conversación nueva
 * o una respuesta vencida), no cada mensaje, para no saturar. Los textos son genéricos a propósito:
 * el aviso aparece en la pantalla bloqueada y no debe mostrar el nombre ni el mensaje del contacto.
 */
@Injectable()
export class PushListener {
  constructor(
    private readonly push: PushService,
    private readonly preferences: PreferencesService,
  ) {}

  @OnEvent(onDomain('conversation.assigned'))
  async onAssigned(event: DomainEventEnvelope<AssignedPayload>) {
    const { conversationId, toUserId } = event.payload;
    if (!toUserId) return;
    if (!(await this.preferences.isEnabled(event.accountId, toUserId, 'assigned'))) return;
    await this.push.sendToUser(event.accountId, toUserId, {
      title: 'Nueva conversación asignada',
      body: 'Tienes un contacto esperando tu respuesta.',
      url: `/bandeja/${conversationId}`,
      tag: `assigned-${conversationId}`,
    });
  }

  @OnEvent(onDomain('sla.breached'))
  async onSlaBreached(event: DomainEventEnvelope<SlaBreachedPayload>) {
    const { conversationId, userId } = event.payload;
    if (!userId) return;
    if (!(await this.preferences.isEnabled(event.accountId, userId, 'sla'))) return;
    await this.push.sendToUser(event.accountId, userId, {
      title: 'Respuesta vencida',
      body: 'Una conversación pasó a otro asesor por no responder a tiempo.',
      url: `/bandeja/${conversationId}`,
      tag: `sla-${conversationId}`,
    });
  }
}
