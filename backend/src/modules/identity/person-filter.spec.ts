import { describe, expect, it } from 'vitest';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { NONE, personWhere } from './person-filter.js';
import { sourceOfInbound } from './person-source.js';

const manager = { accountId: 'a1', userId: 'u1', role: 'MANAGER' } as TenantScope;
const advisor = { accountId: 'a1', userId: 'u2', role: 'ADVISOR' } as TenantScope;

describe('personWhere', () => {
  it('siempre acota a la cuenta y deja fuera a los fusionados', () => {
    expect(personWhere(manager, {})).toMatchObject({ accountId: 'a1', mergedIntoId: null });
  });

  it('un asesor solo ve lo suyo (como responsable o asignado), aunque pida otro responsable', () => {
    const suyo = { OR: [{ ownerId: 'u2' }, { assignees: { some: { userId: 'u2' } } }] };
    expect(personWhere(advisor, { ownerId: 'u9' }).AND).toEqual([suyo]);
    expect(personWhere(advisor, { ownerId: NONE }).AND).toEqual([suyo]);
  });

  it('varios asesores a la vez: los contactos de cualquiera de ellos, y «sin asignar» se suma', () => {
    const de = (u: string) => ({ OR: [{ ownerId: u }, { assignees: { some: { userId: u } } }] });
    expect(personWhere(manager, { ownerIds: ['u8', 'u9'] }).AND).toEqual([{ OR: [de('u8'), de('u9')] }]);
    expect(personWhere(manager, { ownerIds: ['u8', NONE] }).AND).toEqual([{ OR: [de('u8'), { ownerId: null, assignees: { none: {} } }] }]);
    expect(personWhere(manager, { ownerIds: ['u8'], ownerId: 'u8' }).AND).toEqual([de('u8')]);
  });

  it('un asesor sigue viendo solo lo suyo aunque pida varios responsables', () => {
    expect(personWhere(advisor, { ownerIds: ['u8', 'u9'] }).AND).toEqual([{ OR: [{ ownerId: 'u2' }, { assignees: { some: { userId: 'u2' } } }] }]);
  });

  it('«sin responsable» (sin principal ni asignados) y una persona concreta (principal o asignada)', () => {
    expect(personWhere(manager, { ownerId: NONE }).AND).toEqual([{ ownerId: null, assignees: { none: {} } }]);
    expect(personWhere(manager, { ownerId: 'u9' }).AND).toEqual([{ OR: [{ ownerId: 'u9' }, { assignees: { some: { userId: 'u9' } } }] }]);
    expect(personWhere(manager, {}).AND).toEqual([]);
  });

  it('etiquetas «cualquiera»: una sola condición con todas; «todas»: una condición por etiqueta', () => {
    expect(personWhere(manager, { tagIds: ['t1', 't2'], tagMode: 'any' }).AND).toEqual([{ tags: { some: { tagId: { in: ['t1', 't2'] } } } }]);
    expect(personWhere(manager, { tagIds: ['t1', 't2'], tagMode: 'all' }).AND).toEqual([{ tags: { some: { tagId: 't1' } } }, { tags: { some: { tagId: 't2' } } }]);
    // Sin modo se toma «cualquiera»; los repetidos no cuentan dos veces.
    expect(personWhere(manager, { tagIds: ['t1', 't1'] }).AND).toEqual([{ tags: { some: { tagId: { in: ['t1'] } } } }]);
  });

  it('estado y origen, con «sin origen» como caso aparte', () => {
    expect(personWhere(manager, { statuses: ['NEW', 'CUSTOMER'] }).AND).toEqual([{ status: { in: ['NEW', 'CUSTOMER'] } }]);
    expect(personWhere(manager, { sources: ['META_AD'] }).AND).toEqual([{ OR: [{ source: { in: ['META_AD'] } }] }]);
    expect(personWhere(manager, { sources: [NONE] }).AND).toEqual([{ OR: [{ source: null }] }]);
    expect(personWhere(manager, { sources: ['IMPORT', NONE] }).AND).toEqual([{ OR: [{ source: { in: ['IMPORT'] } }, { source: null }] }]);
  });

  it('la búsqueda mira el nombre y el teléfono normalizado', () => {
    const [cond] = personWhere(manager, { search: '300 123 4567' }).AND as { OR: unknown[] }[];
    expect(cond.OR).toHaveLength(3);
    expect(JSON.stringify(cond)).toContain('573001234567');
  });

  it('«@algo» busca por usuario o id en los identificadores, el nombre y el id del contacto', () => {
    const [cond] = personWhere(manager, { search: ' @maria_88 ' }).AND as { OR: unknown[] }[];
    expect(cond.OR).toEqual([
      { id: 'maria_88' },
      { name: { contains: 'maria_88', mode: 'insensitive' } },
      { identifiers: { some: { value: { contains: 'maria_88', mode: 'insensitive' } } } },
    ]);
    expect(personWhere(manager, { search: '@' }).AND).toEqual([]);
  });

  it('seguimiento: solo los marcados con la estrella', () => {
    expect(personWhere(manager, { followUp: true }).AND).toEqual([{ followUp: true }]);
    expect(personWhere(manager, { followUp: false }).AND).toEqual([]);
  });

  it('una línea: solo quienes han tenido chats por ese canal', () => {
    expect(personWhere(manager, { channelId: 'c1' }).AND).toEqual([{ OR: [{ conversations: { some: { channelId: 'c1' } } }, { lineId: 'c1' }] }]);
  });

  it('rango de fechas: por ingreso del contacto o por su último mensaje', () => {
    const from = new Date('2026-12-01T05:00:00Z');
    const to = new Date('2026-12-08T04:59:59Z');
    expect(personWhere(manager, { from, to }).AND).toEqual([{ createdAt: { gte: from, lte: to } }]);
    expect(personWhere(manager, { dateField: 'created', from }).AND).toEqual([{ createdAt: { gte: from } }]);
    expect(personWhere(manager, { dateField: 'lastMessage', from, to }).AND).toEqual([{ conversations: { some: { lastMessageAt: { gte: from, lte: to } } } }]);
  });

  it('sin filtros no agrega condiciones', () => {
    expect(personWhere(manager, { tagIds: [], statuses: [], sources: [] }).AND).toEqual([]);
  });
});

describe('sourceOfInbound', () => {
  it('un anuncio manda sobre el canal', () => {
    expect(sourceOfInbound([{ type: 'PHONE' }], { ctwa_clid: 'x' })).toBe('META_AD');
  });
  it('sin anuncio, el canal sale del tipo de identificador', () => {
    expect(sourceOfInbound([{ type: 'PHONE' }])).toBe('WHATSAPP');
    expect(sourceOfInbound([{ type: 'BSUID' }])).toBe('WHATSAPP');
    expect(sourceOfInbound([{ type: 'IGSID' }])).toBe('INSTAGRAM');
    expect(sourceOfInbound([{ type: 'PSID' }])).toBe('MESSENGER');
    expect(sourceOfInbound([{ type: 'VISIT_ID' }])).toBe('WEBCHAT');
    expect(sourceOfInbound([{ type: 'TELEGRAM_ID' }])).toBe('TELEGRAM');
    expect(sourceOfInbound([{ type: 'TIKTOK_ID' }])).toBe('TIKTOK');
  });
  it('un referral vacío no cuenta como anuncio; sin pista, no se sabe', () => {
    expect(sourceOfInbound([{ type: 'PHONE' }], {})).toBe('WHATSAPP');
    expect(sourceOfInbound([{ type: 'EMAIL' }])).toBeNull();
  });
});
