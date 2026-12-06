import { NotFoundException } from '@nestjs/common';
import type { TenantScope } from '../../common/context/tenant-context.js';
import { AudienceService } from './audience.service.js';

/**
 * Audiencia (T06), sin base de datos: aquí se fija cómo se combinan las fuentes y el alcance de quien pregunta.
 * Las consultas reales a la base están en `test/broadcasts-audience.e2e-spec.ts`.
 */
const manager: TenantScope = { userId: 'u-gerente', accountId: 'acc-1', role: 'MANAGER', isPlatformAdmin: false };
const advisor: TenantScope = { userId: 'u-asesor', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false };

function setup(opts: { importRows?: number;
  importRow?: { uploadedById: string; accountId: string } | null; importPersons?: string[] } = {}) {
  const identity = {
    findPersonIds: vi.fn(async (_acc: string, f: { tagIds?: string[]; ownerIds?: string[]; restrictOwnerId?: string }) => {
      if (f.restrictOwnerId && !f.tagIds?.length) return ['a1', 'a2', 'a3'];
      if (f.restrictOwnerId) return ['a1', 'a2'];
      if (f.tagIds?.length) return ['p1', 'p2', 'p3'];
      return ['p1', 'p2', 'p3', 'p4', 'a1'];
    }),
    sendability: vi.fn(async (_acc: string, ids: string[]) => ids.map((personId) => ({ personId, optedOut: false, blocked: false, hasIdentifier: true }))),
  };
  const pipeline = { personIdsInStages: vi.fn(async (_acc: string, _stageIds: string[]) => ['p2', 'p3', 'p9']) };
  const inbox = { personIdsByConversation: vi.fn(async (_acc: string, _f: object) => ['p3', 'p4']) };
  const prisma = {
    contactImport: { findFirst: vi.fn(async (args: { where: { id: string; accountId: string; uploadedById?: string } }) => {
      const row = opts.importRow === undefined ? { uploadedById: 'u-gerente', accountId: 'acc-1' } : opts.importRow;
      if (!row || row.accountId !== args.where.accountId) return null;
      if (args.where.uploadedById && args.where.uploadedById !== row.uploadedById) return null;
      return { id: args.where.id };
    }) },
    contactImportRow: {
      findMany: vi.fn(async () => (opts.importPersons ?? ['p1', 'x1', 'a1']).map((personId) => ({ personId }))),
      count: vi.fn(async () => (opts.importRows === undefined ? 3 : opts.importRows)),
    },
  };
  const service = new AudienceService(prisma as never, identity as never, pipeline as never, inbox as never);
  return { service, identity, pipeline, inbox, prisma };
}

describe('audience.resolve', () => {
  it('cruza los filtros (Y): etiqueta y etapa dejan solo a quien cumple las dos', async () => {
    const { service } = setup();
    const ids = await service.resolve({ filters: { tagIds: ['t'], stageIds: ['s'] } }, manager);
    expect(ids.sort()).toEqual(['p2', 'p3']);
  });

  it('cruza también el filtro de chats con los demás', async () => {
    const { service } = setup();
    const ids = await service.resolve({ filters: { tagIds: ['t'], stageIds: ['s'], channelIds: ['c'] } }, manager);
    expect(ids).toEqual(['p3']);
  });

  it('filtros sin criterio activo (vacíos) no son «todos»: la audiencia es vacía', async () => {
    const { service } = setup();
    for (const filters of [{}, { tagIds: [] }, { lastMessage: {} }, { tagIds: [], stageIds: [], ownerIds: [], channelIds: [] }]) {
      expect(await service.resolve({ filters }, manager)).toEqual([]);
    }
    expect(await service.resolve({ filters: {}, importId: undefined }, advisor)).toEqual([]);
  });

  it('«todos los contactos» solo con all: true, y un asesor recibe solo los suyos', async () => {
    const { service, identity } = setup();
    expect((await service.resolve({ all: true }, manager)).sort()).toEqual(['a1', 'p1', 'p2', 'p3', 'p4']);
    expect(identity.findPersonIds).toHaveBeenLastCalledWith('acc-1', { restrictOwnerId: undefined });
    expect((await service.resolve({ all: true }, advisor)).sort()).toEqual(['a1', 'a2', 'a3']);
    expect(identity.findPersonIds).toHaveBeenLastCalledWith('acc-1', { restrictOwnerId: 'u-asesor' });
  });

  it('sin filtros ni archivo no hay audiencia', async () => {
    const { service, identity } = setup();
    expect(await service.resolve({}, manager)).toEqual([]);
    expect(identity.findPersonIds).not.toHaveBeenCalled();
  });

  it('suma filtros y archivo (O) sin repetir a nadie', async () => {
    const { service } = setup();
    const ids = await service.resolve({ filters: { tagIds: ['t'] }, importId: 'imp' }, manager);
    expect(ids.sort()).toEqual(['a1', 'p1', 'p2', 'p3', 'x1']);
  });

  it('un asesor recibe solo sus contactos, venga de donde venga la persona', async () => {
    const { service, identity } = setup({ importRow: { uploadedById: 'u-asesor', accountId: 'acc-1' } });
    const ids = await service.resolve({ filters: { stageIds: ['s'] }, importId: 'imp' }, advisor);
    // La etapa trae p2, p3 y p9; ninguno es suyo. Del archivo solo a1 es suyo.
    expect(ids).toEqual(['a1']);
    for (const call of identity.findPersonIds.mock.calls) expect(call[1].restrictOwnerId).toBe('u-asesor');
  });

  it('un asesor con filtro de etiqueta recibe la etiqueta dentro de lo suyo', async () => {
    const { service } = setup();
    expect((await service.resolve({ filters: { tagIds: ['t'] } }, advisor)).sort()).toEqual(['a1', 'a2']);
  });

  it('todas las consultas llevan la cuenta de quien pregunta', async () => {
    const { service, identity, pipeline, inbox, prisma } = setup();
    await service.resolve({ filters: { tagIds: ['t'], stageIds: ['s'], channelIds: ['c'] }, importId: 'imp' }, manager);
    expect(identity.findPersonIds.mock.calls.every((c) => c[0] === 'acc-1')).toBe(true);
    expect(pipeline.personIdsInStages.mock.calls[0][0]).toBe('acc-1');
    expect(inbox.personIdsByConversation.mock.calls[0][0]).toBe('acc-1');
    expect(prisma.contactImport.findFirst.mock.calls[0][0].where.accountId).toBe('acc-1');
    expect((prisma.contactImportRow.findMany.mock.calls[0] as unknown as [{ where: { accountId: string } }])[0].where.accountId).toBe('acc-1');
  });

  it('una carga de otra cuenta responde «no existe»', async () => {
    const { service } = setup({ importRow: { uploadedById: 'u-gerente', accountId: 'otra' } });
    await expect(service.resolve({ importId: 'imp' }, manager)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un asesor no alcanza la carga de otra persona (R1), un gerente sí', async () => {
    const { service } = setup({ importRow: { uploadedById: 'u-otro', accountId: 'acc-1' } });
    await expect(service.resolve({ importId: 'imp' }, advisor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.resolve({ importId: 'imp' }, manager)).resolves.toBeDefined();
  });
});

describe('audience.preview', () => {
  it('cuenta destinatarios y excluidos por motivo; cada persona cae en un solo motivo', async () => {
    const { service, identity } = setup();
    identity.sendability.mockResolvedValue([
      { personId: 'p1', optedOut: false, blocked: false, hasIdentifier: true },
      { personId: 'p2', optedOut: false, blocked: false, hasIdentifier: false },
      { personId: 'p3', optedOut: true, blocked: true, hasIdentifier: false },
      { personId: 'p4', optedOut: true, blocked: false, hasIdentifier: true },
      { personId: 'a1', optedOut: false, blocked: true, hasIdentifier: true },
    ]);
    expect(await service.preview({ all: true }, manager)).toEqual({ recipients: 1, excluded: { NO_IDENTIFIER: 2, OPTED_OUT: 1, BLOCKED: 1 } });
  });

  it('una persona que ya no existe en la cuenta no cuenta como nada', async () => {
    const { service, identity } = setup();
    identity.sendability.mockResolvedValue([{ personId: 'p1', optedOut: false, blocked: false, hasIdentifier: true }]);
    expect(await service.preview({ all: true }, manager)).toEqual({ recipients: 1, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } });
  });

  it('la consulta de envío usa la cuenta de quien pregunta y una sola llamada por lote, no una por persona', async () => {
    const { service, identity } = setup();
    await service.preview({ all: true }, manager);
    expect(identity.sendability).toHaveBeenCalledTimes(1);
    expect(identity.sendability.mock.calls[0][0]).toBe('acc-1');
  });
});

describe('audience.requireImport (carga utilizable)', () => {
  it('una carga con filas se entrega', async () => {
    const { service } = setup();
    await expect(service.requireImport('imp-1', manager)).resolves.toMatchObject({ id: 'imp-1' });
  });

  it('una carga que no existe o es de otra cuenta responde «no existe»', async () => {
    const { service } = setup({ importRow: null });
    await expect(service.requireImport('imp-1', manager)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('una carga cuyas filas ya se borraron se rechaza con IMPORT_EXPIRED', async () => {
    const { service } = setup({ importRows: 0 });
    await expect(service.requireImport('imp-1', manager)).rejects.toMatchObject({ response: { code: 'IMPORT_EXPIRED' } });
  });
});
