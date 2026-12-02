import { toPublicConversation } from './public-conversation.js';

const base = {
  id: 'c1',
  accountId: 'acc-1',
  personId: 'p1',
  channelId: 'ch1',
  assigneeId: 'user-7',
  status: 'OPEN',
  unreadCount: 3,
  lastMessageAt: new Date('2026-12-02T10:00:00Z'),
  lastMessagePreview: 'Hola, quiero cotizar un implante, mi cédula es 123456',
  lastInboundAt: new Date('2026-12-02T09:59:00Z'),
  awaitingSince: new Date('2026-12-02T09:59:00Z'),
  slaDueAt: new Date('2026-12-02T10:05:00Z'),
  aiEnabled: true,
  summary: 'Cliente interesado, presupuesto alto',
  priority: 2,
  referral: { ctwa_clid: 'AbC123', headline: 'Promo' },
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  channel: { id: 'ch1', type: 'WHATSAPP', name: 'Ventas', displayIdentifier: '+57 300 111 2233' },
};

describe('Conversación pública (E8)', () => {
  it('incluye solo los campos acordados', () => {
    const out = toPublicConversation(base);
    expect(Object.keys(out).sort()).toEqual(['channelType', 'createdAt', 'id', 'lastInboundAt', 'lastMessageAt', 'personId', 'status']);
    expect(out).toMatchObject({ id: 'c1', personId: 'p1', channelType: 'WHATSAPP', status: 'OPEN' });
  });

  it('no filtra mensajes, vista previa, resumen de IA, asignado, referral, SLA ni datos del canal', () => {
    const json = JSON.stringify(toPublicConversation(base));
    for (const internal of [
      'cotizar',
      'cédula',
      'lastMessagePreview',
      'Cliente interesado',
      'summary',
      'user-7',
      'assigneeId',
      'AbC123',
      'referral',
      'slaDueAt',
      'awaitingSince',
      'unreadCount',
      'priority',
      'aiEnabled',
      '+57 300',
      'Ventas',
      'displayIdentifier',
      'accountId',
      'acc-1',
      'channelId',
      'ch1',
    ]) {
      expect(json).not.toContain(internal);
    }
  });

  it('una conversación sin mensajes de la persona devuelve lastInboundAt null, no omite el campo', () => {
    const out = toPublicConversation({ ...base, lastInboundAt: null });
    expect(out).toHaveProperty('lastInboundAt', null);
  });

  it('conserva el estado tal cual lo guarda la plataforma', () => {
    for (const status of ['BOT', 'OPEN', 'RESOLVED']) expect(toPublicConversation({ ...base, status }).status).toBe(status);
  });
});
