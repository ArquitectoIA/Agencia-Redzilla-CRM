import { describe, expect, it, vi } from 'vitest';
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
    { userId: 'u1', role: 'ADVISOR' },
  ];
  const push = { sendToUser: vi.fn(async () => ({ sent: 1, removed: 0 })) };
  const preferences = { valuesFor: vi.fn(async (_a: string, list: { userId: string }[]) => new Map(list.map((m) => [m.userId, silenced.includes(m.userId) ? 'ON' : 'OFF']))) };
  const users = { activeMembers: vi.fn(async (_a: string, f: { roles?: Role[] }) => members.filter((m) => !f.roles || f.roles.includes(m.role))) };
  const listener = new PushListener(push as unknown as PushService, preferences as unknown as PreferencesService, {} as unknown as InboxService, users as unknown as UsersService);
  return { listener, push, users };
}

describe('un límite del plan al 80 % avisa a quien administra la cuenta (A5)', () => {
  it('avisa solo al propietario y a los administradores y lleva a Suscripción', async () => {
    const { listener, push, users } = build();
    await listener.onLimitWarning({ accountId: 'acc-1', key: 'contacts', used: 4000, max: 5000 });
    expect(users.activeMembers).toHaveBeenCalledWith('acc-1', { roles: ['OWNER', 'ADMIN'] });
    expect(push.sendToUser.mock.calls.map((c: unknown[]) => c[1]).sort()).toEqual(['a1', 'o1']);
    expect(push.sendToUser).toHaveBeenCalledWith('acc-1', 'o1', expect.objectContaining({ url: '/suscripcion', tag: 'limite-contacts' }));
    expect((push.sendToUser.mock.calls[0] as unknown as [string, string, { body: string }])[2].body).toContain('4.000 de 5.000 contactos activos');
  });

  it('respeta el silencio general de cada persona', async () => {
    const { listener, push } = build(['o1']);
    await listener.onLimitWarning({ accountId: 'acc-1', key: 'users', used: 3, max: 3 });
    expect(push.sendToUser.mock.calls.map((c: unknown[]) => c[1])).toEqual(['a1']);
  });

  it('un fallo al avisar no se propaga a quien publicó el evento', async () => {
    const { listener, push } = build();
    push.sendToUser.mockRejectedValueOnce(new Error('sin red'));
    await expect(listener.onLimitWarning({ accountId: 'acc-1', key: 'users', used: 3, max: 3 })).resolves.toBeUndefined();
  });
});
