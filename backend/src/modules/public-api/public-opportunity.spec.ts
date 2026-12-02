import { toPublicOpportunity } from './public-opportunity.js';

const base = {
  id: 'o1',
  accountId: 'acc-1',
  pipelineId: 'pl1',
  stageId: 's2',
  personId: 'p1',
  conversationId: 'c1',
  ownerId: 'user-7',
  title: 'Implante dental',
  value: { toNumber: () => 1_500_000.5 }, // como el Decimal de Prisma
  currency: 'COP',
  score: 82,
  stageEnteredAt: new Date('2026-12-01T10:00:00Z'),
  closedAt: null,
  lostReason: null,
  lostNote: 'el cliente dijo que mi jefe es difícil',
  attribution: { ctwa_clid: 'AbC123', gclid: 'xyz' },
  createdAt: new Date('2026-11-20T10:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  stage: { id: 's2', name: 'Cotización', kind: 'OPEN', probability: 40, staleDays: 7, color: '#fff', accountId: 'acc-1' },
};

describe('Oportunidad pública (E4)', () => {
  it('incluye solo los campos acordados', () => {
    const out = toPublicOpportunity(base);
    expect(Object.keys(out).sort()).toEqual(
      ['closedAt', 'conversationId', 'createdAt', 'currency', 'id', 'lostReason', 'personId', 'pipelineId', 'stage', 'stageEnteredAt', 'title', 'updatedAt', 'value'].sort(),
    );
    expect(out).toMatchObject({ id: 'o1', personId: 'p1', conversationId: 'c1', pipelineId: 'pl1', title: 'Implante dental', currency: 'COP' });
  });

  it('la etapa lleva solo id, nombre y tipo', () => {
    expect(toPublicOpportunity(base).stage).toEqual({ id: 's2', name: 'Cotización', kind: 'OPEN' });
  });

  it('el valor es un número, venga como Decimal de Prisma o ya numérico', () => {
    expect(toPublicOpportunity(base).value).toBe(1_500_000.5);
    expect(typeof toPublicOpportunity(base).value).toBe('number');
    expect(toPublicOpportunity({ ...base, value: 250 }).value).toBe(250);
    expect(toPublicOpportunity({ ...base, value: 0 }).value).toBe(0);
  });

  it('no filtra dueño, puntaje, atribución, nota de pérdida, cuenta ni probabilidad', () => {
    const json = JSON.stringify(toPublicOpportunity(base));
    for (const internal of ['user-7', 'ownerId', 'score', '82', 'attribution', 'AbC123', 'gclid', 'lostNote', 'jefe', 'accountId', 'acc-1', 'probability', 'stageId', 'staleDays']) {
      expect(json).not.toContain(internal);
    }
  });

  it('una oportunidad perdida muestra el motivo y cuándo se cerró', () => {
    const lost = toPublicOpportunity({ ...base, closedAt: new Date('2026-12-02T09:00:00Z'), lostReason: 'Precio', stage: { ...base.stage, kind: 'LOST' } });
    expect(lost).toMatchObject({ lostReason: 'Precio', stage: { kind: 'LOST' } });
    expect(lost.closedAt).toEqual(new Date('2026-12-02T09:00:00Z'));
  });

  it('sin conversación asociada devuelve null, no omite el campo', () => {
    const out = toPublicOpportunity({ ...base, conversationId: null });
    expect(out).toHaveProperty('conversationId', null);
  });
});
