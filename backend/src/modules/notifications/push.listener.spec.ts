import { describe, expect, it, vi } from 'vitest';
import type { DomainEventEnvelope } from '../events/domain-events.js';
import type { InboxService } from '../inbox/inbox.service.js';
import type { UsersService } from '../users/users.service.js';
import { PushListener } from './push.listener.js';
import type { PreferencesService } from './preferences.service.js';
import type { PushService } from './push.service.js';

type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER';
interface Member {
  userId: string;
  role: Role;
}

const PERSON = { name: 'María López', identifiers: [{ type: 'PHONE', value: '573001234567', retiredAt: null }] };
const LABEL = 'María López · +57 300 123 4567';

interface Setup {
  members?: Member[];
  /** valores por clave y persona; lo que falte vale lo que diga `fallback` */
  values?: Record<string, Record<string, string>>;
  fallback?: Record<string, string>;
  ownerId?: string | null;
  badges?: Record<string, number>;
  unread?: Record<string, { count: number; latest: { type: string; body: string | null }[] }>;
  /** quiénes tienen el chat silenciado ahora */
  silenced?: string[];
}

function build(setup: Setup = {}) {
  const members = setup.members ?? [
    { userId: 'm1', role: 'MANAGER' },
    { userId: 'u1', role: 'ADVISOR' },
  ];
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })) };
  const preferences = {
    valuesFor: vi.fn(async (_account: string, list: Member[], key: string) =>
      new Map(list.map((m) => [m.userId, setup.values?.[key]?.[m.userId] ?? setup.fallback?.[key] ?? 'OFF'])),
    ),
  };
  const inbox = {
    findForSystem: vi.fn(async () => ({ person: PERSON, assigneeId: setup.ownerId === undefined ? 'u1' : setup.ownerId })),
    recentMessages: vi.fn(async () => [{ type: 'TEXT', body: 'Hola, quiero información' }]),
    unreadConversationsFor: vi.fn(async (_a: string, userId: string) => setup.badges?.[userId] ?? 1),
    silencedUsers: vi.fn(async (_a: string, _c: string, userIds: string[]) => new Set(userIds.filter((id) => setup.silenced?.includes(id)))),
    unreadForUser: vi.fn(async (_a: string, _c: string, userId: string) => setup.unread?.[userId] ?? { count: 1, latest: [{ type: 'TEXT', body: 'Hola' }] }),
  };
  const users = {
    activeMembers: vi.fn(async (_a: string, filter: { userIds?: string[]; roles?: Role[] }) =>
      members.filter((m) => (!filter.userIds || filter.userIds.includes(m.userId)) && (!filter.roles || filter.roles.includes(m.role))),
    ),
  };
  const listener = new PushListener(
    push as unknown as PushService,
    preferences as unknown as PreferencesService,
    inbox as unknown as InboxService,
    users as unknown as UsersService,
  );
  return { listener, push, preferences, inbox, users };
}

const envelope = <T>(type: DomainEventEnvelope['type'], payload: T) =>
  ({ eventId: 'e1', accountId: 'a1', type, occurredAt: new Date().toISOString(), payload }) as DomainEventEnvelope<T>;

const sentTo = (push: ReturnType<typeof build>['push']) => push.sendToUser.mock.calls.map((c) => (c as unknown[])[1]);

describe('asignada, respuesta vencida y la IA te pasó', () => {
  it('asignada: avisa con los datos del contacto y abre la conversación', async () => {
    const { listener, push } = build({ fallback: { assigned: 'ON' } });
    await listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ url: '/bandeja/c1', tag: 'open-c1', body: expect.stringContaining(LABEL) }));
  });

  it('asignada con la preferencia apagada, sin dueño o con alguien inactivo: no avisa', async () => {
    const off = build({ fallback: { assigned: 'OFF' } });
    await off.listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    const none = build({ fallback: { assigned: 'ON' } });
    await none.listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: null }));
    const inactive = build({ members: [], fallback: { assigned: 'ON' } });
    await inactive.listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    expect(off.push.sendToUser).not.toHaveBeenCalled();
    expect(none.push.sendToUser).not.toHaveBeenCalled();
    expect(inactive.push.sendToUser).not.toHaveBeenCalled();
  });

  it('respuesta vencida: avisa al asesor que no respondió, si lo tiene activado', async () => {
    const on = build({ fallback: { sla: 'ON' } });
    await on.listener.onSlaBreached(envelope('sla.breached', { conversationId: 'c1', userId: 'u1' }));
    expect(on.push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: 'Respuesta vencida', tag: 'sla-c1' }));
    const off = build({ fallback: { sla: 'OFF' } });
    await off.listener.onSlaBreached(envelope('sla.breached', { conversationId: 'c1', userId: 'u1' }));
    expect(off.push.sendToUser).not.toHaveBeenCalled();
  });

  it('llamada sin atender: avisa a quien se calculó, salvo silencio general o del chat', async () => {
    const { listener, push } = build({ members: [{ userId: 'm1', role: 'MANAGER' }, { userId: 'u1', role: 'ADVISOR' }, { userId: 'u2', role: 'ADVISOR' }], values: { silencio: { u2: 'ON' } }, silenced: ['m1'] });
    await listener.onCallUnattended(envelope('call.unattended', { callId: 'k1', conversationId: 'c1', userIds: ['m1', 'u1', 'u2'] }));
    expect(sentTo(push)).toEqual(['u1']);
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: 'Llamada sin atender', url: '/bandeja/c1', tag: 'call-c1' }));
  });

  it('la IA te pasó: avisa a quien recibe la conversación, si lo tiene activado', async () => {
    const on = build({ fallback: { handoff: 'ON' } });
    await on.listener.onHandoff(envelope('conversation.handoff', { conversationId: 'c1', assigneeId: 'u1' }));
    expect(on.push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: 'Redzy te pasó una conversación', tag: 'open-c1' }));
    const off = build({ fallback: { handoff: 'OFF' } });
    await off.listener.onHandoff(envelope('conversation.handoff', { conversationId: 'c1', assigneeId: 'u1' }));
    const nobody = build({ fallback: { handoff: 'ON' } });
    await nobody.listener.onHandoff(envelope('conversation.handoff', { conversationId: 'c1', assigneeId: null }));
    expect(off.push.sendToUser).not.toHaveBeenCalled();
    expect(nobody.push.sendToUser).not.toHaveBeenCalled();
  });

  it('un fallo al preparar el aviso no se propaga', async () => {
    const { listener, inbox } = build({ fallback: { assigned: 'ON' } });
    inbox.findForSystem.mockRejectedValueOnce(new Error('boom'));
    await expect(listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }))).resolves.toBeUndefined();
  });
});

describe('contacto nuevo', () => {
  const created = (isNewContact: boolean) => envelope('conversation.created', { conversationId: 'c1', isNewContact });

  it('avisa a los gerentes que lo tienen activado, con el contacto y su primer mensaje', async () => {
    const { listener, push } = build({ values: { contact: { m1: 'ON' } } });
    await listener.onConversationCreated(created(true));
    expect(sentTo(push)).toEqual(['m1']);
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'm1', expect.objectContaining({ title: 'Contacto nuevo', body: `${LABEL}: Hola, quiero información`, tag: 'open-c1' }));
  });

  it('no avisa si el contacto ya existía ni a quien lo tiene apagado (por defecto)', async () => {
    const existing = build({ values: { contact: { m1: 'ON' } } });
    await existing.listener.onConversationCreated(created(false));
    const off = build();
    await off.listener.onConversationCreated(created(true));
    expect(existing.push.sendToUser).not.toHaveBeenCalled();
    expect(off.push.sendToUser).not.toHaveBeenCalled();
  });

  it('nunca avisa a un asesor, aunque su valor fuera ON', async () => {
    const { listener, push } = build({ fallback: { contact: 'ON' } });
    await listener.onConversationCreated(created(true));
    expect(sentTo(push)).toEqual(['m1']);
  });
});

describe('mensaje nuevo', () => {
  const received = (over: Partial<{ isNewConversation: boolean; isNewContact: boolean; humanHandling: boolean }> = {}) =>
    envelope('message.received', { conversationId: 'c1', isNewConversation: false, isNewContact: false, humanHandling: true, ...over });

  it('«Solo mis chats»: avisa al dueño y a nadie más', async () => {
    const { listener, push } = build({ fallback: { message: 'MINE' } });
    await listener.onMessageReceived(received());
    expect(sentTo(push)).toEqual(['u1']);
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: LABEL, body: 'Hola', tag: 'msg-c1', silent: false }));
  });

  it('«Todos los chats»: el gerente recibe los de otros; «apagado»: no recibe ninguno', async () => {
    const { listener, push } = build({ values: { message: { m1: 'ALL', u1: 'OFF' } } });
    await listener.onMessageReceived(received());
    expect(sentTo(push)).toEqual(['m1']);
  });

  it('varios sin leer: actualiza el mismo aviso con el número y sin sonar', async () => {
    const { listener, push } = build({
      fallback: { message: 'MINE' },
      unread: { u1: { count: 3, latest: [{ type: 'TEXT', body: 'Hola' }, { type: 'IMAGE', body: null }, { type: 'AUDIO', body: null }] } },
    });
    await listener.onMessageReceived(received());
    expect(push.sendToUser).toHaveBeenCalledWith(
      'a1',
      'u1',
      expect.objectContaining({ title: `${LABEL} · 3 mensajes`, body: 'Hola\n📷 Foto\n🎤 Audio', silent: true }),
    );
  });

  it('el aviso lleva cuántas conversaciones tiene sin leer esa persona, para el número sobre el icono', async () => {
    const { listener, push, inbox } = build({ fallback: { message: 'MINE' }, badges: { u1: 4 } });
    await listener.onMessageReceived(received());
    expect(inbox.unreadConversationsFor).toHaveBeenCalledWith('a1', 'u1', 'ADVISOR');
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ badge: 4 }));
  });

  it('si no se puede contar lo no leído, el aviso sale igual, sin número', async () => {
    const { listener, push, inbox } = build({ fallback: { message: 'MINE' } });
    inbox.unreadConversationsFor.mockRejectedValueOnce(new Error('boom'));
    await listener.onMessageReceived(received());
    const payload = (push.sendToUser.mock.calls[0] as unknown[])[2] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('badge');
  });

  it('sin mensajes sin leer para esa persona: no avisa', async () => {
    const { listener, push } = build({ fallback: { message: 'MINE' }, unread: { u1: { count: 0, latest: [] } } });
    await listener.onMessageReceived(received());
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('conversación recién asignada (la IA no atendía): el dueño ya recibe el aviso de asignación, no este', async () => {
    const { listener, push } = build({ fallback: { message: 'MINE' } });
    await listener.onMessageReceived(received({ isNewConversation: true, humanHandling: false }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('conversación nueva ya con dueño atendiendo: el dueño sí recibe «Mensaje nuevo»', async () => {
    const { listener, push } = build({ fallback: { message: 'MINE' } });
    await listener.onMessageReceived(received({ isNewConversation: true, humanHandling: true }));
    expect(sentTo(push)).toEqual(['u1']);
  });

  it('contacto nuevo que escribe: quien tiene «Contacto nuevo» activado no recibe también «Mensaje nuevo»', async () => {
    const { listener, push } = build({ values: { message: { m1: 'ALL' }, contact: { m1: 'ON' } }, ownerId: null });
    await listener.onMessageReceived(received({ isNewConversation: true, isNewContact: true, humanHandling: false }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('contacto nuevo que escribe, con «Contacto nuevo» apagado: el gerente sí recibe el mensaje', async () => {
    const { listener, push } = build({ values: { message: { m1: 'ALL' }, contact: { m1: 'OFF' } }, ownerId: null });
    await listener.onMessageReceived(received({ isNewConversation: true, isNewContact: true, humanHandling: false }));
    expect(sentTo(push)).toEqual(['m1']);
  });

  it('el dueño que ya no está activo no recibe nada', async () => {
    const { listener, push } = build({ members: [{ userId: 'm1', role: 'MANAGER' }], fallback: { message: 'MINE' } });
    await listener.onMessageReceived(received());
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('un gerente que además es dueño recibe un solo aviso', async () => {
    const { listener, push } = build({ ownerId: 'm1', fallback: { message: 'ALL' } });
    await listener.onMessageReceived(received());
    expect(sentTo(push)).toEqual(['m1']);
  });
});

describe('silencio: un chat silenciado y el silencio general no avisan', () => {
  it('un chat silenciado por esa persona no le avisa de la asignación, pero sí a otra persona', async () => {
    const a = build({ fallback: { assigned: 'ON' }, silenced: ['u1'] });
    await a.listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    expect(a.push.sendToUser).not.toHaveBeenCalled();
    const b = build({ fallback: { assigned: 'ON' }, silenced: ['u1'] });
    await b.listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'm1' }));
    expect(sentTo(b.push)).toEqual(['m1']);
  });

  it('el silencio general apaga la asignación, la respuesta vencida y el traspaso de la IA', async () => {
    const { listener, push } = build({ fallback: { assigned: 'ON', sla: 'ON', handoff: 'ON' }, values: { silencio: { u1: 'ON' } } });
    await listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    await listener.onSlaBreached(envelope('sla.breached', { conversationId: 'c1', userId: 'u1' }));
    await listener.onHandoff(envelope('conversation.handoff', { conversationId: 'c1', assigneeId: 'u1' }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('mensaje nuevo: avisa a quien no silenció y no a quien sí (chat o silencio general)', async () => {
    const { listener, push } = build({
      members: [
        { userId: 'm1', role: 'MANAGER' },
        { userId: 'm2', role: 'MANAGER' },
        { userId: 'u1', role: 'ADVISOR' },
      ],
      fallback: { message: 'ALL' },
      values: { message: { u1: 'MINE' }, silencio: { m2: 'ON' } },
      silenced: ['u1'],
    });
    await listener.onMessageReceived(envelope('message.received', { conversationId: 'c1', isNewConversation: false, humanHandling: false }));
    expect(sentTo(push)).toEqual(['m1']);
  });

  it('contacto nuevo: la persona con silencio general no recibe el aviso', async () => {
    const { listener, push } = build({ members: [{ userId: 'm1', role: 'MANAGER' }], fallback: { contact: 'ON' }, values: { silencio: { m1: 'ON' } } });
    await listener.onConversationCreated(envelope('conversation.created', { conversationId: 'c1', isNewContact: true }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('silenciar no cambia el número de no leídos del aviso de quien sí lo recibe', async () => {
    const { listener, push } = build({ fallback: { message: 'ALL' }, members: [{ userId: 'm1', role: 'MANAGER' }], badges: { m1: 4 }, unread: { m1: { count: 2, latest: [{ type: 'TEXT', body: 'Hola' }] } } });
    await listener.onMessageReceived(envelope('message.received', { conversationId: 'c1', isNewConversation: false, humanHandling: false }));
    expect(push.sendToUser).toHaveBeenCalledTimes(1);
    // El aviso conserva el número de no leídos de la conversación y el de la insignia de la app.
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'm1', expect.objectContaining({ badge: 4, body: expect.stringContaining('Hola') }));
  });
});

describe('recordatorio personal', () => {
  const due = { taskId: 't1', personId: 'p1', userId: 'u1', title: 'Escribirle a María' };
  it('avisa a quien lo creó y abre la hoja de vida del contacto', async () => {
    const { listener, push } = build();
    await listener.onTaskDue(envelope('task.due', due));
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: 'Recordatorio', body: 'Escribirle a María', url: '/contactos?c=p1', tag: 'reminder-t1' }));
  });
  it('con el silencio general encendido no avisa', async () => {
    const { listener, push } = build({ values: { silencio: { u1: 'ON' } } });
    await listener.onTaskDue(envelope('task.due', due));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });
  it('si la persona ya no está activa, no avisa', async () => {
    const { listener, push } = build({ members: [] });
    await listener.onTaskDue(envelope('task.due', due));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });
});
