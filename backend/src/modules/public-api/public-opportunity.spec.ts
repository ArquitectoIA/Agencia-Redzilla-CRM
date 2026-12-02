import { toPublicAttribution, toPublicOpportunity } from './public-opportunity.js';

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
  attribution: { ctwa_clid: 'AbC123', ad_id: '120201', headline: 'Promo de diciembre' },
  createdAt: new Date('2026-11-20T10:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  stage: { id: 's2', name: 'Cotización', kind: 'OPEN', probability: 40, staleDays: 7, color: '#fff', accountId: 'acc-1' },
};

describe('Oportunidad pública (E4)', () => {
  it('incluye solo los campos acordados', () => {
    const out = toPublicOpportunity(base);
    expect(Object.keys(out).sort()).toEqual(
      [
        'attribution',
        'closedAt',
        'conversationId',
        'createdAt',
        'currency',
        'id',
        'lostReason',
        'ownerId',
        'personId',
        'pipelineId',
        'stage',
        'stageEnteredAt',
        'title',
        'updatedAt',
        'value',
      ].sort(),
    );
    expect(out).toMatchObject({ id: 'o1', personId: 'p1', conversationId: 'c1', pipelineId: 'pl1', ownerId: 'user-7', title: 'Implante dental', currency: 'COP' });
  });

  it('Q2: devuelve el id del dueño tal cual, y null si no tiene', () => {
    expect(toPublicOpportunity(base).ownerId).toBe('user-7');
    expect(toPublicOpportunity({ ...base, ownerId: null })).toHaveProperty('ownerId', null);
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

  it('no filtra puntaje, nota de pérdida, cuenta ni datos internos de la etapa', () => {
    const json = JSON.stringify(toPublicOpportunity(base));
    for (const internal of ['score', '82', 'lostNote', 'jefe', 'accountId', 'acc-1', 'probability', 'stageId', 'staleDays']) {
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

  it('Q3: lleva la atribución de la oportunidad', () => {
    expect(toPublicOpportunity(base).attribution).toEqual({ ctwa_clid: 'AbC123', ad_id: '120201', headline: 'Promo de diciembre' });
  });

  it('Q3: la atribución que sale pasa siempre por la lista cerrada de claves', () => {
    const dirty = { ...base, attribution: { gclid: 'g1', secreto_interno: 'no-debe-salir', nested: { a: 1 } } };
    const out = toPublicOpportunity(dirty);
    expect(out.attribution).toEqual({ gclid: 'g1' });
    expect(JSON.stringify(out)).not.toMatch(/secreto_interno|no-debe-salir|nested/);
  });

  it('Q3: sin atribución guardada devuelve null, no omite el campo', () => {
    expect(toPublicOpportunity({ ...base, attribution: null })).toHaveProperty('attribution', null);
  });
});

describe('Atribución pública (E4b): lista cerrada de claves', () => {
  it('conserva las claves acordadas con valor de texto o número', () => {
    expect(toPublicAttribution({ ctwa_clid: 'a', ad_id: '1', headline: 'h', gclid: 'g', visit_id: 'v' })).toEqual({
      ctwa_clid: 'a',
      ad_id: '1',
      headline: 'h',
      gclid: 'g',
      visit_id: 'v',
    });
    expect(toPublicAttribution({ ad_id: 120201 })).toEqual({ ad_id: 120201 });
  });

  it('descarta cualquier clave que no esté en la lista, aunque venga con datos', () => {
    const out = toPublicAttribution({ ctwa_clid: 'a', secreto_interno: 'x', apiKey: 'rzk_', email: 'a@b.co', user: 'u1' });
    expect(out).toEqual({ ctwa_clid: 'a' });
    expect(JSON.stringify(out)).not.toMatch(/secreto|apiKey|email|u1/);
  });

  it('descarta los valores que no son texto ni número (objetos, listas, booleanos, nulos)', () => {
    expect(toPublicAttribution({ ctwa_clid: { a: 1 }, ad_id: ['1'], headline: true, gclid: null, visit_id: undefined })).toBeNull();
    expect(toPublicAttribution({ ctwa_clid: 'a', ad_id: { x: 1 } })).toEqual({ ctwa_clid: 'a' });
  });

  it('descarta los números no finitos y los textos vacíos o demasiado largos', () => {
    expect(toPublicAttribution({ ad_id: Number.NaN, gclid: Infinity })).toBeNull();
    expect(toPublicAttribution({ ctwa_clid: '', headline: '   ' })).toBeNull();
    expect(toPublicAttribution({ headline: 'x'.repeat(501) })).toBeNull();
    expect(toPublicAttribution({ headline: 'x'.repeat(500) })).toEqual({ headline: 'x'.repeat(500) });
  });

  it.each([[null], [undefined], ['texto'], [42], [true], [['ctwa_clid']], [{}]])('un valor que no es un objeto con datos (%j) da null', (raw) => {
    expect(toPublicAttribution(raw)).toBeNull();
  });

  it('no depende de claves heredadas del prototipo', () => {
    const polluted = Object.create({ ctwa_clid: 'heredada' }) as Record<string, unknown>;
    expect(toPublicAttribution(polluted)).toBeNull();
  });
});
