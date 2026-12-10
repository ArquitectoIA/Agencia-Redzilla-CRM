import { describe, expect, it, vi } from 'vitest';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsStatsService, whatsappMode } from './contacts-stats.service.js';

describe('ContactsStatsService', () => {
  const count = vi.fn(async ({ where }: { where: { AND: object[] } }) => where.AND.length);
  const service = new ContactsStatsService({ person: { count }, membership: { count: vi.fn(async () => 4) }, channelConnection: { findMany: vi.fn(async () => [{ id: 'c1', type: 'WHATSAPP', name: 'Ventas', displayIdentifier: '+57 300 123 4567', settings: {} }, { id: 'c2', type: 'WHATSAPP', name: 'Soporte', displayIdentifier: '+57 300 000 0002', settings: { mode: 'COEXISTENCE' } }, { id: 'c3', type: 'WEBCHAT', name: 'Web', displayIdentifier: null, settings: {} }]) } } as never);
  const run = (role: string) => TenantContext.run({ accountId: 'a1', userId: 'u1', role } as TenantScope, () => service.summary());

  it('trae las cifras y los canales conectados', async () => {
    const r = await run('MANAGER');
    expect(Object.keys(r)).toEqual(['total', 'channels']);
    expect(r.channels[0].displayIdentifier).toBe('+57 300 123 4567');
    expect(r.channels.every((c) => typeof c.total === 'number')).toBe(true);
  });

  it('cada WhatsApp dice si va por API o en coexistencia; los demás canales no tienen modo', async () => {
    const r = await run('MANAGER');
    expect(r.channels.map((c) => c.mode)).toEqual(['API', 'COEXISTENCE', null]);
    expect(whatsappMode(null)).toBe('API');
  });

  it('con una línea, cuenta solo a quienes han chateado por ella', async () => {
    count.mockClear();
    await TenantContext.run({ accountId: 'a1', userId: 'u1', role: 'MANAGER' } as TenantScope, () => service.summary('c1'));
    const where = count.mock.calls[0][0].where as { AND: object[] };
    expect(where.AND).toContainEqual({ OR: [{ conversations: { some: { channelId: 'c1' } } }, { lineId: 'c1' }] });
  });
});
