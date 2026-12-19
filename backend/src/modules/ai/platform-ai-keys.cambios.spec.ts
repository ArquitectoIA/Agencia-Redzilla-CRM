import { describe, expect, it, vi } from 'vitest';
import { PlatformAiKeysService } from './platform-ai-keys.service.js';

describe('PlatformAiKeysService.cambios (G3)', () => {
  const build = () => {
    const findMany = vi.fn(async (_q: { where: { AND: unknown[] } }) => []);
    return { findMany, service: new PlatformAiKeysService({ platformAiKeyChange: { findMany } } as never, {} as never, {} as never, [] as never) };
  };

  it('sin filtros no restringe nada y ordena lo más reciente primero', async () => {
    const { service, findMany } = build();
    await service.cambios({ take: 11 });
    expect(findMany).toHaveBeenCalledWith({ where: { AND: [] }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 11 });
  });

  it('filtra por persona, acción, fechas y cursor', async () => {
    const { service, findMany } = build();
    const desde = new Date('2027-01-01T05:00:00Z');
    const hasta = new Date('2027-01-02T04:59:59Z');
    const at = new Date('2027-01-01T12:00:00Z');
    await service.cambios({ take: 5, personaId: 'op1', acciones: ['TEST'], desde, hasta, despuesDe: { at, id: 'k9' } });
    expect(findMany.mock.calls[0][0].where.AND).toEqual([
      { action: { in: ['TEST'] } },
      { userId: 'op1' },
      { createdAt: { gte: desde, lte: hasta } },
      { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: 'k9' } }] },
    ]);
  });

  it('con solo «desde» o solo «hasta» también filtra por fecha', async () => {
    const { service, findMany } = build();
    const d = new Date('2027-01-01T05:00:00Z');
    await service.cambios({ take: 5, desde: d });
    await service.cambios({ take: 5, hasta: d });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual({ createdAt: { gte: d } });
    expect(findMany.mock.calls[1][0].where.AND).toContainEqual({ createdAt: { lte: d } });
  });
});
