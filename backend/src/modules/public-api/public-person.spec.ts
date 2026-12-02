import { toPublicPerson } from './public-person.js';

const base = {
  id: 'p1',
  accountId: 'acc-1',
  name: 'Ana',
  avatarUrl: null,
  ownerId: 'u1',
  city: 'Bogotá',
  language: 'es',
  customFields: { plan: 'oro' },
  summary: 'Resumen escrito por la IA',
  qualification: { presupuesto: 'alto' },
  score: 87,
  consentAt: null,
  optedOutAt: null,
  mergedIntoId: null,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  identifiers: [
    { id: 'i1', type: 'PHONE', value: '573001112233', retiredAt: null, method: 'EXACT', scope: '', createdAt: new Date() },
    { id: 'i2', type: 'PHONE', value: '573009998877', retiredAt: new Date('2026-11-30T00:00:00Z'), method: 'EXACT', scope: '', createdAt: new Date() },
    { id: 'i3', type: 'EMAIL', value: 'ana@correo.co', retiredAt: null, method: 'MANUAL', scope: '', createdAt: new Date() },
  ],
  tags: [{ tag: { id: 't1', name: 'vip', color: '#fff', category: null, accountId: 'acc-1', createdAt: new Date() } }],
  notes: [{ id: 'n1', body: 'nota privada' }],
};

describe('Persona pública (B17)', () => {
  it('incluye solo los campos estables del contrato', () => {
    const out = toPublicPerson(base);
    expect(Object.keys(out).sort()).toEqual(
      ['city', 'createdAt', 'customFields', 'id', 'identifiers', 'language', 'name', 'tags', 'updatedAt'].sort(),
    );
    expect(out).toMatchObject({ id: 'p1', name: 'Ana', city: 'Bogotá', language: 'es', customFields: { plan: 'oro' }, tags: ['vip'] });
  });

  it('no filtra resumen de IA, puntaje, precalificación, notas, dueño ni cuenta', () => {
    const json = JSON.stringify(toPublicPerson(base));
    for (const secret of ['Resumen escrito por la IA', 'presupuesto', '87', 'nota privada', 'u1', 'acc-1', 'ownerId', 'accountId', 'score']) {
      expect(json).not.toContain(secret);
    }
  });

  it('muestra solo identificadores vigentes, con tipo y valor', () => {
    const out = toPublicPerson(base);
    expect(out.identifiers).toEqual([
      { type: 'PHONE', value: '573001112233' },
      { type: 'EMAIL', value: 'ana@correo.co' },
    ]);
  });

  it('una persona sin identificadores ni etiquetas da listas vacías', () => {
    const out = toPublicPerson({ ...base, identifiers: [], tags: [] });
    expect(out.identifiers).toEqual([]);
    expect(out.tags).toEqual([]);
  });
});
