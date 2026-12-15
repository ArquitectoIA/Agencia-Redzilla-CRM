import { describe, expect, it, vi } from 'vitest';
import type { DomainEventEnvelope } from '../events/domain-events.js';
import type { InboxService } from '../inbox/inbox.service.js';
import type { UsersService } from '../users/users.service.js';
import { PushListener } from './push.listener.js';
import type { PreferencesService } from './preferences.service.js';
import type { PushService } from './push.service.js';

type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER';

function build(silenced: string[] = []) {
  const members: { userId: string; role: Role }[] = [
    { userId: 'o1', role: 'OWNER' },
    { userId: 'a1', role: 'ADMIN' },
    { userId: 'm1', role: 'MANAGER' },
    { userId: 'u1', role: 'ADVISOR' },
  ];
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })) };
  const preferences = { valuesFor: vi.fn(async (_a: string, list: { userId: string }[]) => new Map(list.map((m) => [m.userId, silenced.includes(m.userId) ? 'ON' : 'OFF']))) };
  const users = { activeMembers: vi.fn(async (_a: string, f: { userIds?: string[]; roles?: Role[] }) => members.filter((m) => (!f.userIds || f.userIds.includes(m.userId)) && (!f.roles || f.roles.includes(m.role)))) };
  const listener = new PushListener(push as unknown as PushService, preferences as unknown as PreferencesService, {} as unknown as InboxService, users as unknown as UsersService);
  return { listener, push, users };
}

const failing = (payload: object = { subscriptionId: 'w1', label: 'Mi ERP', consecutiveFailures: 5 }) =>
  ({ eventId: 'e1', accountId: 'acc-1', type: 'webhook.failing', occurredAt: '2026-12-15T10:00:00.000Z', payload }) as DomainEventEnvelope<{ subscriptionId: string; label: string; consecutiveFailures: number }>;

describe('un webhook que falla avisa a quien administra la cuenta', () => {
  it('avisa solo al propietario y a los administradores, con el nombre del webhook y el camino a Ajustes', async () => {
    const { listener, push, users } = build();
    await listener.onWebhookFailing(failing());
    expect(users.activeMembers).toHaveBeenCalledWith('acc-1', { roles: ['OWNER', 'ADMIN'] });
    expect(push.sendToUser.mock.calls.map((c: unknown[]) => c[1]).sort()).toEqual(['a1', 'o1']);
    expect(push.sendToUser).toHaveBeenCalledWith('acc-1', 'o1', expect.objectContaining({ title: 'Un webhook está fallando', url: '/ajustes?tab=api', tag: 'webhook-w1' }));
    const notice = (push.sendToUser.mock.calls[0] as unknown as [string, string, { body: string }])[2];
    expect(notice.body).toContain('Mi ERP');
    expect(notice.body).toContain('5');
  });

  it('respeta el silencio general de cada persona', async () => {
    const { listener, push } = build(['o1']);
    await listener.onWebhookFailing(failing());
    expect(push.sendToUser.mock.calls.map((c: unknown[]) => c[1])).toEqual(['a1']);
  });

  it('un fallo al avisar no afecta a quien publicó el evento', async () => {
    const { listener, push } = build();
    push.sendToUser.mockRejectedValueOnce(new Error('sin red'));
    await expect(listener.onWebhookFailing(failing())).resolves.toBeUndefined();
  });
});
