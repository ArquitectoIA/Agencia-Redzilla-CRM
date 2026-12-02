import { describe, expect, it, vi } from 'vitest';
import type { DomainEventEnvelope } from '../events/domain-events.js';
import { PushListener } from './push.listener.js';
import type { PushService } from './push.service.js';

function build() {
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })) };
  return { listener: new PushListener(push as unknown as PushService), push };
}

const envelope = <T>(type: DomainEventEnvelope['type'], payload: T) =>
  ({ eventId: 'e1', accountId: 'a1', type, occurredAt: new Date().toISOString(), payload }) as DomainEventEnvelope<T>;

describe('PushListener', () => {
  it('conversación asignada: avisa al asesor nuevo y abre esa conversación', async () => {
    const { listener, push } = build();
    await listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1' }));
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ url: '/bandeja/c1', tag: 'assigned-c1' }));
  });

  it('conversación que queda sin asignar: no avisa a nadie', async () => {
    const { listener, push } = build();
    await listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: null }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('respuesta vencida: avisa al asesor que no respondió', async () => {
    const { listener, push } = build();
    await listener.onSlaBreached(envelope('sla.breached', { conversationId: 'c1', userId: 'u1' }));
    expect(push.sendToUser).toHaveBeenCalledWith('a1', 'u1', expect.objectContaining({ title: 'Respuesta vencida', tag: 'sla-c1' }));
  });

  it('respuesta vencida sin dueño: no avisa a nadie', async () => {
    const { listener, push } = build();
    await listener.onSlaBreached(envelope('sla.breached', { conversationId: 'c1', userId: null }));
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('los avisos no muestran datos del contacto (van a la pantalla bloqueada)', async () => {
    const { listener, push } = build();
    await listener.onAssigned(envelope('conversation.assigned', { conversationId: 'c1', toUserId: 'u1', personName: 'María Pérez', body: 'hola' }));
    const payload = JSON.stringify((push.sendToUser.mock.calls[0] as unknown[])[2]);
    expect(payload).not.toContain('María');
    expect(payload).not.toContain('hola');
  });
});
