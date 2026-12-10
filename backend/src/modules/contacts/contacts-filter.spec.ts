import { describe, expect, it } from 'vitest';
import { bulkSchema } from './contacts-bulk.service.js';
import { filterQuery, toPersonFilter } from './contacts-filter.js';

describe('filterQuery (filtros en la URL)', () => {
  it('separa las listas por comas', () => {
    const q = filterQuery.parse({ tagIds: 't1, t2', statuses: 'NEW,CUSTOMER', sources: 'META_AD,NONE', tagMode: 'all' });
    expect(q.tagIds).toEqual(['t1', 't2']);
    expect(q.statuses).toEqual(['NEW', 'CUSTOMER']);
    expect(q.sources).toEqual(['META_AD', 'NONE']);
  });
  it('rechaza estados u orígenes que no existen', () => {
    expect(() => filterQuery.parse({ statuses: 'NEW,INVENTADO' })).toThrow();
    expect(() => filterQuery.parse({ sources: 'FAX' })).toThrow();
    expect(() => filterQuery.parse({ tagMode: 'ninguna' })).toThrow();
  });
  it('una lista vacía es «sin filtro»', () => {
    expect(filterQuery.parse({ statuses: '' }).statuses).toEqual([]);
  });
});

describe('fechas del filtro', () => {
  it('acepta fechas ISO y las vuelve fechas', () => {
    const q = filterQuery.parse({ dateField: 'lastMessage', from: '2026-12-01T05:00:00.000Z', to: '2026-12-08T04:59:59.999Z' });
    const f = toPersonFilter(q);
    expect(f.dateField).toBe('lastMessage');
    expect(f.from).toEqual(new Date('2026-12-01T05:00:00.000Z'));
    expect(f.to).toEqual(new Date('2026-12-08T04:59:59.999Z'));
  });
  it('rechaza fechas mal escritas o un campo que no existe', () => {
    expect(() => filterQuery.parse({ from: 'ayer' })).toThrow();
    expect(() => filterQuery.parse({ dateField: 'otro' })).toThrow();
  });
});

describe('toPersonFilter', () => {
  it('une la etiqueta suelta (formato anterior) con las nuevas, sin repetir', () => {
    expect(toPersonFilter({ tagId: 't1', tagIds: ['t1', 't2'] }).tagIds).toEqual(['t1', 't2']);
    expect(toPersonFilter({}).tagIds).toBeUndefined();
  });
});

describe('bulkSchema', () => {
  const action = { type: 'addTag', tagId: 't1' } as const;
  it('acepta los elegidos o el filtro, pero no ambos ni ninguno', () => {
    expect(bulkSchema.safeParse({ ids: ['a'], action }).success).toBe(true);
    expect(bulkSchema.safeParse({ filter: { statuses: ['NEW'] }, action }).success).toBe(true);
    expect(bulkSchema.safeParse({ action }).success).toBe(false);
    expect(bulkSchema.safeParse({ ids: ['a'], filter: {}, action }).success).toBe(false);
  });
  it('valida cada acción', () => {
    expect(bulkSchema.safeParse({ ids: ['a'], action: { type: 'assign', ownerId: null } }).success).toBe(true);
    expect(bulkSchema.safeParse({ ids: ['a'], action: { type: 'status', status: 'LOST' } }).success).toBe(true);
    expect(bulkSchema.safeParse({ ids: ['a'], action: { type: 'status', status: 'OTRO' } }).success).toBe(false);
    expect(bulkSchema.safeParse({ ids: ['a'], action: { type: 'borrar' } }).success).toBe(false);
    expect(bulkSchema.safeParse({ ids: ['a'], action: { type: 'addTag' } }).success).toBe(false);
  });
  it('topa los elegidos en 5 000', () => {
    expect(bulkSchema.safeParse({ ids: Array.from({ length: 5001 }, (_, i) => String(i)), action }).success).toBe(false);
  });
});
