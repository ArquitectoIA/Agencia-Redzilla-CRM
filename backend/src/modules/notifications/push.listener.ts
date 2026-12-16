import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MANAGE_ROLES } from '../../common/context/tenant-context.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { InboxService } from '../inbox/inbox.service.js';
import { UsersService } from '../users/users.service.js';
import type { PreferenceKey } from './notification-catalog.js';
import { cleanText, contactLabel, previewOf } from './notice-text.js';
import { assignedNotice, callMissedNotice, contactNotice, handoffNotice, messageNotice, limitWarningNotice, slaNotice, webhookFailingNotice } from './notices.js';
import { LIMITE_AL_80, type LimiteAl80Evento } from '../plan-limits/plan-limits.constants.js';
import { PreferencesService } from './preferences.service.js';
import { PushService } from './push.service.js';
import type { PushPayload } from './web-push.client.js';

interface AssignedPayload {
  conversationId: string;
  toUserId: string | null;
}
interface SlaBreachedPayload {
  conversationId: string;
  /** El asesor que no respondió a tiempo (null si la conversación no tenía dueño). */
  userId: string | null;
}
interface ConversationCreatedPayload {
  conversationId: string;
  isNewContact?: boolean;
}
interface HandoffPayload {
  conversationId: string;
  assigneeId: string | null;
}
interface TaskDuePayload {
  taskId: string;
  personId: string | null;
  userId: string;
  title: string;
}
interface MentionedPayload {
  personId: string;
  noteId: string;
  mentionedUserIds: string[];
  authorName: string;
  personName: string | null;
  snippet: string;
}
interface MessageReceivedPayload {
  conversationId: string;
  isNewConversation: boolean;
  isNewContact?: boolean;
  humanHandling: boolean;
}

/**
 * Convierte eventos de dominio en avisos push (spec avisos-configurables). Cada aviso respeta la preferencia de quien
 * lo recibe, solo llega a personas activas de la cuenta y nunca se repite: un contacto nuevo que escribe recibe
 * «Contacto nuevo» y no «Mensaje nuevo», y una conversación recién asignada avisa de la asignación, no del primer mensaje.
 * Un fallo al avisar no debe afectar a quien publicó el evento: se registra (sin datos del contacto) y se sigue.
 */
@Injectable()
export class PushListener {
  private readonly logger = new Logger(PushListener.name);

  constructor(
    private readonly push: PushService,
    private readonly preferences: PreferencesService,
    private readonly inbox: InboxService,
    private readonly users: UsersService,
  ) {}

  @OnEvent(onDomain('conversation.assigned'))
  async onAssigned(event: DomainEventEnvelope<AssignedPayload>) {
    const { conversationId, toUserId } = event.payload;
    if (!toUserId) return;
    await this.safely('assigned', event, async () => {
      if (!(await this.wants(event.accountId, toUserId, 'assigned'))) return;
      const label = await this.labelOf(event.accountId, conversationId);
      await this.deliver(event.accountId, conversationId, [toUserId], assignedNotice(conversationId, label));
    });
  }

  /** Alguien te mencionó (`@tu nombre`) en una observación de la ficha de un cliente. */
  @OnEvent(onDomain('person.mentioned'))
  async onMentioned(event: DomainEventEnvelope<MentionedPayload>) {
    const { personId, noteId, mentionedUserIds, authorName, personName, snippet } = event.payload;
    await this.safely('mention', event, async () => {
      const members = await this.users.activeMembers(event.accountId, { userIds: mentionedUserIds });
      const general = await this.preferences.valuesFor(event.accountId, members, 'silencio');
      for (const member of members) {
        if (general.get(member.userId) === 'ON') continue;
        await this.push.sendToUser(event.accountId, member.userId, {
          title: `${authorName} te mencionó`,
          body: `${personName ?? 'Un contacto'}: ${cleanText(snippet, 120)}`,
          url: `/contactos?c=${encodeURIComponent(personId)}`,
          tag: `mention-${noteId}`,
        });
      }
    });
  }

  /** Llegó la hora de un recordatorio personal: avisa a quien lo creó (salvo con el silencio general encendido). */
  @OnEvent(onDomain('task.due'))
  async onTaskDue(event: DomainEventEnvelope<TaskDuePayload>) {
    const { taskId, personId, userId, title } = event.payload;
    await this.safely('task-due', event, async () => {
      const members = await this.users.activeMembers(event.accountId, { userIds: [userId] });
      if (members.length === 0) return;
      const general = await this.preferences.valuesFor(event.accountId, members, 'silencio');
      if (general.get(userId) === 'ON') return;
      await this.push.sendToUser(event.accountId, userId, { title: 'Recordatorio', body: cleanText(title, 140), url: personId ? `/contactos?c=${encodeURIComponent(personId)}` : '/seguimientos', tag: `reminder-${taskId}` });
    });
  }

  /** Entró una llamada de WhatsApp y nadie estaba conectado: avisa por el dispositivo a quien se le calculó (respeta el silencio general y el del chat). */
  @OnEvent(onDomain('call.unattended'))
  async onCallUnattended(event: DomainEventEnvelope<{ conversationId: string; userIds: string[] }>) {
    const { conversationId, userIds } = event.payload;
    await this.safely('call', event, async () => {
      const label = await this.labelOf(event.accountId, conversationId);
      await this.deliver(event.accountId, conversationId, userIds, callMissedNotice(conversationId, label));
    });
  }

  @OnEvent(onDomain('sla.breached'))
  async onSlaBreached(event: DomainEventEnvelope<SlaBreachedPayload>) {
    const { conversationId, userId } = event.payload;
    if (!userId) return;
    await this.safely('sla', event, async () => {
      if (!(await this.wants(event.accountId, userId, 'sla'))) return;
      const label = await this.labelOf(event.accountId, conversationId);
      await this.deliver(event.accountId, conversationId, [userId], slaNotice(conversationId, label));
    });
  }

  /** Un webhook llegó al límite de fallos seguidos: se avisa a quien administra la cuenta (propietario y administradores). */
  @OnEvent(onDomain('webhook.failing'))
  async onWebhookFailing(event: DomainEventEnvelope<{ subscriptionId: string; label: string; consecutiveFailures: number }>) {
    const { subscriptionId, label, consecutiveFailures } = event.payload;
    await this.safely('webhook', event, async () => {
      const admins = await this.users.activeMembers(event.accountId, { roles: ['OWNER', 'ADMIN'] });
      const silenced = await this.preferences.valuesFor(event.accountId, admins, 'silencio');
      const notice = webhookFailingNotice(subscriptionId, label, consecutiveFailures);
      for (const admin of admins) {
        if (silenced.get(admin.userId) === 'ON') continue;
        await this.push.sendToUser(event.accountId, admin.userId, notice);
      }
    });
  }

  /** A5 · Un límite del plan llegó al 80 %: se avisa a quien administra la cuenta (propietario y administradores), una sola vez. */
  @OnEvent(LIMITE_AL_80)
  async onLimitWarning(event: LimiteAl80Evento) {
    try {
      const admins = await this.users.activeMembers(event.accountId, { roles: ['OWNER', 'ADMIN'] });
      const silenced = await this.preferences.valuesFor(event.accountId, admins, 'silencio');
      const notice = limitWarningNotice(event.key, event.used, event.max);
      for (const admin of admins) {
        if (silenced.get(admin.userId) === 'ON') continue;
        await this.push.sendToUser(event.accountId, admin.userId, notice);
      }
    } catch (e) {
      this.logger.error(`Aviso del 80 % no enviado a la cuenta ${event.accountId}: ${(e as Error).name}`);
    }
  }

  @OnEvent(onDomain('conversation.handoff'))
  async onHandoff(event: DomainEventEnvelope<HandoffPayload>) {
    const { conversationId, assigneeId } = event.payload;
    if (!assigneeId) return;
    await this.safely('handoff', event, async () => {
      if (!(await this.wants(event.accountId, assigneeId, 'handoff'))) return;
      const label = await this.labelOf(event.accountId, conversationId);
      await this.deliver(event.accountId, conversationId, [assigneeId], handoffNotice(conversationId, label));
    });
  }

  @OnEvent(onDomain('conversation.created'))
  async onConversationCreated(event: DomainEventEnvelope<ConversationCreatedPayload>) {
    const { conversationId, isNewContact } = event.payload;
    if (!isNewContact) return;
    await this.safely('contact', event, async () => {
      const managers = await this.users.activeMembers(event.accountId, { roles: [...MANAGE_ROLES] });
      const values = await this.preferences.valuesFor(event.accountId, managers, 'contact');
      const recipients = managers.filter((m) => values.get(m.userId) === 'ON');
      if (recipients.length === 0) return;
      const conversation = await this.inbox.findForSystem(event.accountId, conversationId);
      if (!conversation) return;
      const [first] = await this.inbox.recentMessages(event.accountId, conversationId, 1);
      const notice = contactNotice(conversationId, contactLabel(conversation.person), first ? previewOf(first) : previewOf({ type: 'TEXT' }));
      await this.deliver(event.accountId, conversationId, recipients.map((m) => m.userId), notice);
    });
  }

  @OnEvent(onDomain('message.received'))
  async onMessageReceived(event: DomainEventEnvelope<MessageReceivedPayload>) {
    const { conversationId, isNewConversation, isNewContact, humanHandling } = event.payload;
    await this.safely('message', event, async () => {
      const { accountId } = event;
      const conversation = await this.inbox.findForSystem(accountId, conversationId);
      if (!conversation) return;
      const ownerId = conversation.assigneeId;

      const managers = await this.users.activeMembers(accountId, { roles: [...MANAGE_ROLES] });
      const owner = ownerId && !managers.some((m) => m.userId === ownerId) ? await this.users.activeMembers(accountId, { userIds: [ownerId] }) : [];
      const candidates = [...managers, ...owner];
      const values = await this.preferences.valuesFor(accountId, candidates, 'message');
      // Un contacto nuevo que escribe ya avisa como «Contacto nuevo» a quien lo tiene activado.
      const contactValues = isNewContact && isNewConversation ? await this.preferences.valuesFor(accountId, managers, 'contact') : new Map();

      const recipients = candidates.filter((m) => {
        const value = values.get(m.userId);
        if (!value || value === 'OFF') return false;
        const isOwner = m.userId === ownerId;
        if (value === 'MINE' && !isOwner) return false;
        // Una conversación recién asignada ya avisa de la asignación.
        if (isOwner && isNewConversation && !humanHandling) return false;
        if (contactValues.get(m.userId) === 'ON') return false;
        return true;
      });
      if (recipients.length === 0) return;

      const label = contactLabel(conversation.person);
      for (const member of recipients) {
        const { count, latest } = await this.inbox.unreadForUser(accountId, conversationId, member.userId);
        if (count === 0) continue;
        // El primero de una ráfaga suena; los siguientes actualizan el mismo aviso sin sonar.
        const badge = await this.inbox.unreadConversationsFor(accountId, member.userId, member.role).catch(() => undefined);
        const notice = messageNotice(conversationId, label, count, latest.map(previewOf), count > 1, badge);
        await this.deliver(accountId, conversationId, [member.userId], notice);
      }
    });
  }

  /** ¿Esta persona sigue activa en la cuenta y quiere este aviso? (spec A5, A15) */
  private async wants(accountId: string, userId: string, key: PreferenceKey): Promise<boolean> {
    const members = await this.users.activeMembers(accountId, { userIds: [userId] });
    if (members.length === 0) return false;
    const values = await this.preferences.valuesFor(accountId, members, key);
    return values.get(userId) === 'ON';
  }

  private async labelOf(accountId: string, conversationId: string): Promise<string> {
    const conversation = await this.inbox.findForSystem(accountId, conversationId);
    return contactLabel(conversation?.person);
  }

  /**
   * Envía el aviso a cada persona salvo a quien lo tiene silenciado: con el silencio general encendido, o con ese chat
   * silenciado ahora. Es el único camino de envío, así ningún tipo de aviso se salta el silencio.
   */
  private async deliver(accountId: string, conversationId: string, userIds: string[], notice: PushPayload) {
    if (userIds.length === 0) return;
    const members = await this.users.activeMembers(accountId, { userIds });
    const [general, chat] = await Promise.all([this.preferences.valuesFor(accountId, members, 'silencio'), this.inbox.silencedUsers(accountId, conversationId, userIds)]);
    for (const userId of userIds) {
      if (general.get(userId) === 'ON' || chat.has(userId)) continue;
      await this.push.sendToUser(accountId, userId, notice);
    }
  }

  private async safely(kind: string, event: DomainEventEnvelope<unknown>, work: () => Promise<void>) {
    try {
      await work();
    } catch (err) {
      this.logger.warn(`No se pudo preparar el aviso «${kind}» (cuenta ${event.accountId}): ${err instanceof Error ? err.message : 'error'}`);
    }
  }
}
