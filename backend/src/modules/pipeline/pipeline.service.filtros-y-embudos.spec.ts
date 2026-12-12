import { ConflictException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PipelineService } from './pipeline.service.js';

const dueno = { userId: 'u1', accountId: 'acc-1', role: 'OWNER' as const, isPlatformAdmin: false };

/** Tablero con filtros del chat y varios embudos: lo que cambia en el servidor al filtrar, crear y borrar embudos. */
describe('PipelineService: filtros del tablero', () => {
  it('canal y fechas del chat se resuelven primero en las conversaciones y limitan las oportunidades a esos chats', async () => {
    const convFindMany = vi.fn(async (_args: Record<string, unknown>) => [{ id: 'c1' }]);
    const oppFindMany = vi.fn(async (_args: Record<string, unknown>) => []);
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', stages: [] })) },
      opportunity: { findMany: oppFindMany },
      conversation: { findMany: convFindMany },
      personIdentifier: { findMany: vi.fn(async () => []) },
      conversationUserState: { findMany: vi.fn(async () => []) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.board({ channel: 'WHATSAPP', interactionTo: '2026-12-01T00:00:00.000Z', seenFrom: '2026-11-01T00:00:00.000Z' }));
    const conv = convFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(conv.where).toMatchObject({ accountId: 'acc-1', channel: { type: 'WHATSAPP' }, lastMessageAt: { lte: new Date('2026-12-01T00:00:00.000Z') }, lastInboundAt: { gte: new Date('2026-11-01T00:00:00.000Z') } });
    const opp = oppFindMany.mock.calls[0]![0] as { where: { AND: unknown[] } };
    expect(opp.where.AND).toContainEqual({ conversationId: { in: ['c1'] } });
  });

  it('sin filtros del chat no consulta conversaciones para filtrar', async () => {
    const convFindMany = vi.fn(async () => []);
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', stages: [] })) },
      opportunity: { findMany: vi.fn(async () => []) },
      conversation: { findMany: convFindMany },
      personIdentifier: { findMany: vi.fn(async () => []) },
      conversationUserState: { findMany: vi.fn(async () => []) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.board({ search: 'ana' }));
    expect(convFindMany).not.toHaveBeenCalled();
  });
});

describe('PipelineService: filtro de asesores', () => {
  const prismaCon = (oppFindMany: ReturnType<typeof vi.fn>) => ({
    pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', channelId: null, stages: [] })) },
    opportunity: { findMany: oppFindMany },
    conversation: { findMany: vi.fn(async () => []) },
    personIdentifier: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []) },
  });

  it('varios asesores separados por coma se piden con «in»; uno solo, directo', async () => {
    const oppFindMany = vi.fn(async (_args: Record<string, unknown>) => []);
    const service = new PipelineService(prismaCon(oppFindMany) as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.board({ ownerId: 'a1,a2, a1' }));
    expect((oppFindMany.mock.calls[0]![0] as { where: Record<string, unknown> }).where.ownerId).toEqual({ in: ['a1', 'a2'] });
    await TenantContext.run(dueno, () => service.board({ ownerId: 'a1' }));
    expect((oppFindMany.mock.calls[1]![0] as { where: Record<string, unknown> }).where.ownerId).toBe('a1');
  });
});

describe('PipelineService: varios embudos', () => {
  const lista = vi.fn(async () => []);
  const auditoria = { log: vi.fn(async () => undefined) };
  const tiempoReal = { toAccount: vi.fn() };
  const servicio = (prisma: object) => new PipelineService(prisma as never, tiempoReal as never, {} as never, auditoria as never);

  it('el embudo nuevo nace con las etapas por defecto, al final de las pestañas y en la cuenta de quien lo crea', async () => {
    const createMany = vi.fn(async (_args: { data: { accountId: string; pipelineId: string; position: number }[] }) => ({ count: 6 }));
    const create = vi.fn(async (_args: unknown) => ({ id: 'nuevo' }));
    const prisma = { pipeline: { findMany: vi.fn(async () => [{ position: 0 }, { position: 1 }]), create }, stage: { createMany } };
    // La segunda lectura (la lista final) también pasa por findMany.
    await TenantContext.run(dueno, () => servicio(prisma).createPipeline('Postventa'));
    expect(create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', name: 'Postventa', position: 2, channelId: null, isDefault: false, kind: 'SALES' } });
    const data = createMany.mock.calls[0]![0].data;
    expect(data).toHaveLength(6);
    expect(data.every((s) => s.accountId === 'acc-1' && s.pipelineId === 'nuevo')).toBe(true);
  });

  it('el primer embudo de una cuenta sin embudos queda como principal', async () => {
    const create = vi.fn(async (_args: unknown) => ({ id: 'primero' }));
    const prisma = { pipeline: { findMany: vi.fn(async () => []), create }, stage: { createMany: vi.fn(async () => ({ count: 6 })) } };
    await TenantContext.run(dueno, () => servicio(prisma).createPipeline('Ventas'));
    expect(create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', name: 'Ventas', position: 0, channelId: null, isDefault: true, kind: 'SALES' } });
  });

  it('se puede borrar cualquier embudo, también con oportunidades: se van sus oportunidades y etapas', async () => {
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'p', name: 'Ventas', isDefault: false })), delete: vi.fn(async () => ({})), findMany: lista },
      opportunity: { count: vi.fn(async () => 3), deleteMany: vi.fn(async () => ({})) },
      stage: { deleteMany: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (ops: unknown[]) => ops),
    };
    await TenantContext.run(dueno, () => servicio(prisma).deletePipeline('p'));
    expect(prisma.opportunity.deleteMany).toHaveBeenCalledWith({ where: { pipelineId: 'p' } });
    expect(prisma.stage.deleteMany).toHaveBeenCalledWith({ where: { pipelineId: 'p' } });
    expect(prisma.pipeline.delete).toHaveBeenCalledWith({ where: { id: 'p' } });
    expect(auditoria.log).toHaveBeenCalledWith('pipeline.deleted', 'Pipeline', 'p', { name: 'Ventas', opportunities: 3 });
  });

  it('al borrar el principal, el que queda primero pasa a ser el principal', async () => {
    const update = vi.fn(async () => ({}));
    const prisma = {
      pipeline: { findFirst: vi.fn().mockResolvedValueOnce({ id: 'p', name: 'Ventas', isDefault: true }).mockResolvedValueOnce({ id: 'q' }), delete: vi.fn(async () => ({})), update, findMany: lista },
      opportunity: { count: vi.fn(async () => 0), deleteMany: vi.fn(async () => ({})) },
      stage: { deleteMany: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (ops: unknown[]) => ops),
    };
    await TenantContext.run(dueno, () => servicio(prisma).deletePipeline('p'));
    expect(update).toHaveBeenCalledWith({ where: { id: 'q' }, data: { isDefault: true } });
  });

  it('el último embudo también se puede borrar: no queda ninguno y no se promueve nada', async () => {
    const update = vi.fn();
    const prisma = {
      pipeline: { findFirst: vi.fn().mockResolvedValueOnce({ id: 'p', name: 'Ventas', isDefault: true }).mockResolvedValueOnce(null), delete: vi.fn(async () => ({})), update, findMany: lista },
      opportunity: { count: vi.fn(async () => 0), deleteMany: vi.fn(async () => ({})) },
      stage: { deleteMany: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (ops: unknown[]) => ops),
    };
    await TenantContext.run(dueno, () => servicio(prisma).deletePipeline('p'));
    expect(update).not.toHaveBeenCalled();
  });

  it('reordenar guarda la posición según el orden recibido y rechaza embudos de otra cuenta', async () => {
    const update = vi.fn((args: unknown) => args);
    const prisma = { pipeline: { findMany: vi.fn(async () => [{ id: 'b' }, { id: 'a' }]), update }, $transaction: vi.fn(async (ops: unknown[]) => ops) };
    await TenantContext.run(dueno, () => servicio(prisma).reorderPipelines(['b', 'a']));
    expect(update).toHaveBeenNthCalledWith(1, { where: { id: 'b' }, data: { position: 0 } });
    expect(update).toHaveBeenNthCalledWith(2, { where: { id: 'a' }, data: { position: 1 } });
    const ajeno = { pipeline: { findMany: vi.fn(async () => [{ id: 'a' }]), update }, $transaction: vi.fn() };
    await expect(TenantContext.run(dueno, () => servicio(ajeno).reorderPipelines(['a', 'zzz']))).rejects.toThrow(/cuenta/);
    expect(ajeno.$transaction).not.toHaveBeenCalled();
  });
});

describe('PipelineService: quitar una oportunidad del embudo', () => {
  const auditoria = { log: vi.fn(async () => undefined) };
  const servicio = (prisma: object) => new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, auditoria as never);

  it('la borra y deja constancia', async () => {
    const prisma = { opportunity: { findFirst: vi.fn(async () => ({ id: 'o', title: 'Ana', personId: 'pe', ownerId: null })), delete: vi.fn(async () => ({})) } };
    await TenantContext.run(dueno, () => servicio(prisma).removeOpportunity('o'));
    expect(prisma.opportunity.delete).toHaveBeenCalledWith({ where: { id: 'o' } });
    expect(auditoria.log).toHaveBeenCalledWith('opportunity.removed', 'Opportunity', 'o', { title: 'Ana', personId: 'pe' });
  });

  it('el asesor no puede quitar la de otro y el observador no puede quitar ninguna', async () => {
    const prisma = { opportunity: { findFirst: vi.fn(async () => ({ id: 'o', title: 'Ana', personId: 'pe', ownerId: 'otro' })), delete: vi.fn() } };
    await expect(TenantContext.run({ ...dueno, role: 'ADVISOR' as never }, () => servicio(prisma).removeOpportunity('o'))).rejects.toThrow(/tu oportunidad/);
    await expect(TenantContext.run({ ...dueno, role: 'VIEWER' as never }, () => servicio(prisma).removeOpportunity('o'))).rejects.toThrow(/observador/);
    expect(prisma.opportunity.delete).not.toHaveBeenCalled();
  });
});

describe('PipelineService: agregar contactos a mano', () => {
  const servicio = (prisma: object) => new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, { log: vi.fn(async () => undefined) } as never);

  it('ofrece solo los contactos que no están abiertos en ese embudo y busca por nombre o dato', async () => {
    const findMany = vi.fn(async (_args: unknown) => []);
    const prisma = { pipeline: { findFirst: vi.fn(async () => ({ id: 'p' })) }, person: { findMany } };
    await TenantContext.run(dueno, () => servicio(prisma).availableContacts('p', 'ana'));
    const where = (findMany.mock.calls[0]![0] as { where: Record<string, unknown> }).where;
    expect(where.accountId).toBe('acc-1');
    expect(where.mergedIntoId).toBeNull();
    expect(where.opportunities).toEqual({ none: { pipelineId: 'p', stage: { kind: 'OPEN' } } });
    expect(where.OR).toHaveLength(2);
  });

  it('agrega cada contacto enlazado a su chat más reciente y cuenta los que ya estaban', async () => {
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ channelId: null })) },
      person: { findMany: vi.fn(async () => [{ id: 'a', name: 'Ana' }, { id: 'b', name: null }]) },
      conversation: { findFirst: vi.fn().mockResolvedValueOnce({ id: 'c1' }).mockResolvedValueOnce(null) },
    };
    const svc = servicio(prisma);
    const create = vi.spyOn(svc, 'create').mockResolvedValueOnce({} as never).mockRejectedValueOnce(new ConflictException('ya'));
    const r = await TenantContext.run(dueno, () => svc.addContacts('p', ['a', 'b', 'a']));
    expect(r).toEqual({ added: 1, skipped: 1, sinLinea: 0 });
    expect(create).toHaveBeenNthCalledWith(1, { personId: 'a', title: 'Ana', pipelineId: 'p', stageId: undefined, conversationId: 'c1' });
    expect(create).toHaveBeenNthCalledWith(2, { personId: 'b', title: 'Contacto', pipelineId: 'p', stageId: undefined, conversationId: undefined });
  });

  it('en el embudo de un número solo entran (y solo se ofrecen) contactos que escribieron desde ese número, con el chat de ese número', async () => {
    const findMany = vi.fn(async (_args: unknown) => []);
    const ofrece = { pipeline: { findFirst: vi.fn(async () => ({ id: 'p', channelId: 'n1' })) }, person: { findMany } };
    await TenantContext.run(dueno, () => servicio(ofrece).availableContacts('p'));
    expect((findMany.mock.calls[0]![0] as { where: Record<string, unknown> }).where.conversations).toEqual({ some: { channelId: 'n1' } });
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ channelId: 'n1' })) },
      person: { findMany: vi.fn(async () => [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Beto' }]) },
      conversation: { findFirst: vi.fn().mockResolvedValueOnce({ id: 'c-n1' }).mockResolvedValueOnce(null) },
    };
    const svc = servicio(prisma);
    const create = vi.spyOn(svc, 'create').mockResolvedValue({} as never);
    const r = await TenantContext.run(dueno, () => svc.addContacts('p', ['a', 'b']));
    expect(r).toEqual({ added: 1, skipped: 0, sinLinea: 1 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ personId: 'a', conversationId: 'c-n1' }));
    expect((prisma.conversation.findFirst.mock.calls[0]![0] as { where: Record<string, unknown> }).where.channelId).toBe('n1');
  });

  it('con una etapa elegida los deja en esa etapa; no acepta etapas ajenas; también deja añadir a Ganado o Perdido', async () => {
    const stage = { findFirst: vi.fn().mockResolvedValueOnce({ kind: 'OPEN' }).mockResolvedValueOnce(null).mockResolvedValueOnce({ kind: 'WON' }) };
    const prisma = { stage, pipeline: { findFirst: vi.fn(async () => ({ channelId: null })) }, person: { findMany: vi.fn(async () => [{ id: 'a', name: 'Ana' }]) }, conversation: { findFirst: vi.fn(async () => null) } };
    const svc = servicio(prisma);
    const create = vi.spyOn(svc, 'create').mockResolvedValue({} as never);
    await TenantContext.run(dueno, () => svc.addContacts('p', ['a'], 'e2'));
    expect(create).toHaveBeenCalledWith({ personId: 'a', title: 'Ana', pipelineId: 'p', stageId: 'e2', conversationId: undefined });
    await expect(TenantContext.run(dueno, () => svc.addContacts('p', ['a'], 'ajena'))).rejects.toThrow(/no es de ese embudo/);
    await TenantContext.run(dueno, () => svc.addContacts('p', ['a'], 'ganada'));
    expect(create).toHaveBeenLastCalledWith({ personId: 'a', title: 'Ana', pipelineId: 'p', stageId: 'ganada', conversationId: undefined });
  });

  it('rechaza contactos de otra cuenta y al observador', async () => {
    const prisma = { pipeline: { findFirst: vi.fn(async () => ({ channelId: null })) }, person: { findMany: vi.fn(async () => [{ id: 'a', name: 'Ana' }]) } };
    await expect(TenantContext.run(dueno, () => servicio(prisma).addContacts('p', ['a', 'ajeno']))).rejects.toThrow(/no existe/);
    await expect(TenantContext.run({ ...dueno, role: 'VIEWER' as never }, () => servicio(prisma).addContacts('p', ['a']))).rejects.toThrow(/observador/);
  });
});

describe('PipelineService: un embudo por número', () => {
  const servicio = (prisma: object) => new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, { log: vi.fn(async () => undefined) } as never);
  const base = (usado: { name: string } | null, canalDeLaCuenta = true) => ({
    channelConnection: { findFirst: vi.fn(async () => (canalDeLaCuenta ? { id: 'n1' } : null)) },
    pipeline: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => usado), create: vi.fn(async (_a: unknown) => ({ id: 'nuevo' })), update: vi.fn(async () => ({})) },
    stage: { createMany: vi.fn(async () => ({ count: 6 })) },
  });

  it('crea el embudo ligado al número elegido', async () => {
    const prisma = base(null);
    await TenantContext.run(dueno, () => servicio(prisma).createPipeline('Ventas 1', 'n1'));
    expect(prisma.pipeline.create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', name: 'Ventas 1', position: 0, channelId: 'n1', isDefault: true, kind: 'SALES' } });
  });

  it('no deja crear un segundo embudo para el mismo número', async () => {
    const prisma = base({ name: 'Ventas 1' });
    await expect(TenantContext.run(dueno, () => servicio(prisma).createPipeline('Otro', 'n1'))).rejects.toThrow(/ya tiene su embudo/);
    expect(prisma.pipeline.create).not.toHaveBeenCalled();
  });

  it('no acepta un número de otra cuenta', async () => {
    const prisma = base(null, false);
    await expect(TenantContext.run(dueno, () => servicio(prisma).createPipeline('X', 'ajeno'))).rejects.toThrow(/no es de esta cuenta/);
  });

  it('al editar, cambiar a un número ya usado por otro embudo falla; quitarlo (null) sí se puede', async () => {
    const prisma = { ...base({ name: 'Otro' }), };
    prisma.pipeline.findFirst = vi.fn().mockResolvedValueOnce({ id: 'p' }).mockResolvedValueOnce({ name: 'Otro' }).mockResolvedValueOnce({ id: 'p' });
    await expect(TenantContext.run(dueno, () => servicio(prisma).updatePipeline('p', { channelId: 'n1' }))).rejects.toThrow(/Solo puede haber un embudo por número/);
    await TenantContext.run(dueno, () => servicio(prisma).updatePipeline('p', { channelId: null }));
    expect(prisma.pipeline.update).toHaveBeenCalledWith({ where: { id: 'p' }, data: { channelId: null } });
  });
});

describe('PipelineService: columnas desde el tablero', () => {
  const auditoria = { log: vi.fn(async () => undefined) };
  const servicio = (prisma: object) => new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, auditoria as never);
  const etapas = [
    { id: 'a', kind: 'OPEN', pipelineId: 'p', position: 0 },
    { id: 'b', kind: 'OPEN', pipelineId: 'p', position: 1 },
    { id: 'w', kind: 'WON', pipelineId: 'p', position: 2 },
    { id: 'l', kind: 'LOST', pipelineId: 'p', position: 3 },
  ];
  const conTx = (prisma: Record<string, unknown>) => ({ ...prisma, $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)), pipeline: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => ({ id: 'p', stages: etapas })) } });

  it('la columna nueva queda al final de las abiertas, antes de Ganado y Perdido', async () => {
    const update = vi.fn(async () => ({}));
    const prisma = conTx({ stage: { create: vi.fn(async () => ({ id: 'n' })), update } });
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Seguimiento'));
    expect(update.mock.calls.map((c) => (c as unknown as [{ where: { id: string }; data: { position: number } }])[0]).map((a) => [a.where.id, a.data.position])).toEqual([['a', 0], ['b', 1], ['n', 2], ['w', 3], ['l', 4]]);
  });

  it('la columna nueva puede traer su probabilidad de compra (10 % si no se dice)', async () => {
    const create = vi.fn(async () => ({ id: 'n' }));
    const prisma = conTx({ stage: { create, update: vi.fn(async () => ({})) } });
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Demo', 60));
    expect(create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ name: 'Demo', probability: 60 }) });
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Otra'));
    expect(create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ probability: 10 }) });
  });

  it('se puede crear una columna de venta concretada o perdida: queda al final, sin probabilidad que preguntar', async () => {
    const update = vi.fn(async () => ({}));
    const create = vi.fn(async () => ({ id: 'n' }));
    const prisma = conTx({ stage: { create, update } });
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Ganado con anticipo', 55, 'WON'));
    expect(create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ kind: 'WON', probability: 100 }) });
    expect(update.mock.calls.map((c) => (c as unknown as [{ where: { id: string } }])[0].where.id)).toEqual(['a', 'b', 'w', 'l', 'n']);
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Descartado', 55, 'LOST'));
    expect(create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ kind: 'LOST', probability: 0 }) });
  });

  it('en un embudo libre se pueden crear columnas libres (abiertas, sin probabilidad) y de venta; el embudo libre nace con columnas libres', async () => {
    const update = vi.fn(async () => ({}));
    const create = vi.fn(async () => ({ id: 'n' }));
    const prisma = conTx({ stage: { create, update } });
    await TenantContext.run(dueno, () => servicio(prisma).addStage('p', 'Por responder', 55, 'FREE', '#3b82f6'));
    expect(create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ flow: true, probability: 0, color: '#3b82f6' }) });
    expect(update.mock.calls.map((c) => (c as unknown as [{ where: { id: string } }])[0].where.id)).toEqual(['a', 'b', 'n', 'w', 'l']);
    const createMany = vi.fn(async () => ({}));
    const pCreate = vi.fn(async () => ({ id: 'np' }));
    const prisma2 = { pipeline: { findMany: vi.fn(async () => []), create: pCreate, findFirst: vi.fn() }, stage: { createMany }, channelConnection: { findFirst: vi.fn() } };
    await TenantContext.run(dueno, () => servicio(prisma2).createPipeline('Procesos', null, 'FREE'));
    expect(pCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ kind: 'FREE' }) });
    const filas = (createMany.mock.calls[0] as unknown as [{ data: { flow: boolean; kind: string }[] }])[0].data;
    expect(filas.every((f) => f.flow && f.kind === 'OPEN')).toBe(true);
  });

  it('la probabilidad de una columna abierta se edita; en Ganado y Perdido no', async () => {
    const update = vi.fn(async () => ({}));
    const findFirst = vi.fn().mockResolvedValueOnce({ id: 'a', kind: 'OPEN' }).mockResolvedValueOnce({ id: 'w', kind: 'WON' });
    const prisma = conTx({ stage: { findFirst, update } });
    await TenantContext.run(dueno, () => servicio(prisma).renameStage('a', { probability: 45 }));
    expect(update).toHaveBeenCalledWith({ where: { id: 'a' }, data: { probability: 45 } });
    await expect(TenantContext.run(dueno, () => servicio(prisma).renameStage('w', { probability: 45 }))).rejects.toThrow(/columnas abiertas/);
  });

  it('Ganado y Perdido también se pueden quitar, pero no la última columna abierta', async () => {
    const del = vi.fn(async () => ({}));
    const prisma = conTx({ stage: { findFirst: vi.fn().mockResolvedValueOnce(etapas[2]).mockResolvedValueOnce(etapas[0]), findMany: vi.fn().mockResolvedValueOnce(etapas).mockResolvedValueOnce([etapas[0], etapas[2], etapas[3]]), delete: del, update: vi.fn(async () => ({})) }, opportunity: { count: vi.fn(async () => 0) } });
    await TenantContext.run(dueno, () => servicio(prisma).deleteStage('w'));
    expect(del).toHaveBeenCalledWith({ where: { id: 'w' } });
    await expect(TenantContext.run(dueno, () => servicio(prisma).deleteStage('a'))).rejects.toThrow(/al menos una columna abierta/);
  });

  it('con oportunidades pide el destino; con destino las pasa; con «none» las saca del embudo', async () => {
    const updateMany = vi.fn(async () => ({}));
    const deleteMany = vi.fn(async () => ({}));
    const del = vi.fn(async () => ({}));
    const update = vi.fn(async () => ({}));
    const base = { stage: { findFirst: vi.fn(async () => etapas[0]), findMany: vi.fn(async () => etapas), delete: del, update }, opportunity: { count: vi.fn(async () => 2), updateMany, deleteMany } };
    const prisma = conTx(base);
    await expect(TenantContext.run(dueno, () => servicio(prisma).deleteStage('a'))).rejects.toThrow(/elige a qué columna/);
    await expect(TenantContext.run(dueno, () => servicio(prisma).deleteStage('a', 'w'))).rejects.toThrow(/elige a qué columna/);
    await TenantContext.run(dueno, () => servicio(prisma).deleteStage('a', 'b'));
    expect(updateMany).toHaveBeenCalledWith({ where: { stageId: 'a' }, data: { stageId: 'b', stageEnteredAt: expect.any(Date), closedAt: null, lostReason: null, lostNote: null } });
    expect(deleteMany).not.toHaveBeenCalled();
    await TenantContext.run(dueno, () => servicio(prisma).deleteStage('a', 'none'));
    expect(deleteMany).toHaveBeenCalledWith({ where: { stageId: 'a' } });
    expect(del).toHaveBeenCalledTimes(2);
  });

  it('reordena las columnas con la lista completa y rechaza listas incompletas', async () => {
    const update = vi.fn(async () => ({}));
    const prisma = conTx({ stage: { findMany: vi.fn(async () => etapas.map((e) => ({ id: e.id }))), update } });
    await TenantContext.run(dueno, () => servicio(prisma).reorderStages('p', ['b', 'a', 'l', 'w']));
    expect(update).toHaveBeenNthCalledWith(1, { where: { id: 'b' }, data: { position: 0 } });
    expect(update).toHaveBeenNthCalledWith(4, { where: { id: 'w' }, data: { position: 3 } });
    await expect(TenantContext.run(dueno, () => servicio(prisma).reorderStages('p', ['a', 'b']))).rejects.toThrow(/todas las columnas/);
  });

  it('mueve todas las oportunidades de una columna a otra abierta, y no a una cerrada', async () => {
    const updateMany = vi.fn(async () => ({ count: 4 }));
    const prisma = { stage: { findFirst: vi.fn().mockResolvedValueOnce(etapas[0]).mockResolvedValueOnce(etapas[1]).mockResolvedValueOnce(etapas[0]).mockResolvedValueOnce(etapas[2]) }, opportunity: { updateMany } };
    const r = await TenantContext.run(dueno, () => servicio(prisma).moveAllFromStage('a', 'b'));
    expect(r).toEqual({ moved: 4 });
    expect(updateMany).toHaveBeenCalledWith({ where: { stageId: 'a', accountId: 'acc-1' }, data: { stageId: 'b', stageEnteredAt: expect.any(Date), closedAt: null, lostReason: null, lostNote: null } });
    await expect(TenantContext.run(dueno, () => servicio(prisma).moveAllFromStage('a', 'w'))).rejects.toThrow(/una por una/);
    // Solo algunas: la lista de ids acota qué oportunidades se pasan.
    prisma.stage.findFirst.mockResolvedValueOnce(etapas[0]).mockResolvedValueOnce(etapas[1]);
    await TenantContext.run(dueno, () => servicio(prisma).moveAllFromStage('a', 'b', ['o1', 'o2']));
    expect(updateMany).toHaveBeenLastCalledWith({ where: { stageId: 'a', accountId: 'acc-1', id: { in: ['o1', 'o2'] } }, data: expect.objectContaining({ stageId: 'b' }) });
  });

  it('mueve oportunidades elegidas (de varias columnas) a una columna abierta del mismo embudo, no a una cerrada', async () => {
    const updateMany = vi.fn(async () => ({ count: 3 }));
    const prisma = { stage: { findFirst: vi.fn().mockResolvedValueOnce(etapas[1]).mockResolvedValueOnce(etapas[2]) }, opportunity: { updateMany } };
    const r = await TenantContext.run(dueno, () => servicio(prisma).moveMany(['o1', 'o2', 'o3'], 'b'));
    expect(r).toEqual({ moved: 3 });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: { in: ['o1', 'o2', 'o3'] }, accountId: 'acc-1', pipelineId: etapas[1].pipelineId, stageId: { not: 'b' } }, data: expect.objectContaining({ stageId: 'b' }) });
    await expect(TenantContext.run(dueno, () => servicio(prisma).moveMany(['o1'], 'w'))).rejects.toThrow(/una por una/);
  });
});

describe('PipelineService: embudos por número', () => {
  const servicio = (prisma: object) => new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, { log: vi.fn(async () => undefined) } as never);
  const evento = { accountId: 'acc-1', payload: { conversationId: 'c1', personId: 'p1', referral: null } } as never;

  it('un chat nuevo entra al embudo de su número; sin embudo para ese número, a uno que no sea de ningún número; si no hay, a ninguno', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce({ id: 'del-numero' }).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'sin-numero' }).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const prisma = {
      pipeline: { count: vi.fn(async () => 2), findFirst },
      opportunity: { count: vi.fn(async () => 0) },
      person: { findUnique: vi.fn(async () => ({ name: 'Ana' })) },
      conversation: { findUnique: vi.fn(async () => ({ channelId: 'n1' })) },
    };
    const svc = servicio(prisma);
    const crear = vi.spyOn(svc, 'createForSystem').mockResolvedValue({} as never);
    await svc.onConversationCreated(evento);
    expect(crear).toHaveBeenLastCalledWith('acc-1', expect.objectContaining({ pipelineId: 'del-numero' }));
    await svc.onConversationCreated(evento);
    expect(crear).toHaveBeenLastCalledWith('acc-1', expect.objectContaining({ pipelineId: 'sin-numero' }));
    expect(findFirst.mock.calls[2]![0]).toMatchObject({ where: { accountId: 'acc-1', channelId: null } });
    crear.mockClear();
    await svc.onConversationCreated(evento);
    expect(crear).not.toHaveBeenCalled(); // todos los embudos son de otros números
  });

  it('al crear una oportunidad en el embudo de un número se exige un chat de ese número y se enlaza con él', async () => {
    const opp = { create: vi.fn(async (a: unknown) => a), findFirst: vi.fn(async () => null) };
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'p', channelId: 'n1', stages: [{ id: 's1' }] })) },
      conversation: { findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'c-n1' }) },
      stage: { findFirst: vi.fn() },
      opportunity: opp,
    };
    const svc = new PipelineService(prisma as never, { toAccount: vi.fn() } as never, {} as never, { log: vi.fn(async () => undefined) } as never);
    await expect(svc.createForSystem('acc-1', { personId: 'p1', title: 'Ana', pipelineId: 'p' })).rejects.toThrow(/no ha escrito desde el número/);
    expect(opp.create).not.toHaveBeenCalled();
    await svc.createForSystem('acc-1', { personId: 'p1', title: 'Ana', pipelineId: 'p' }).catch(() => undefined);
    expect((prisma.conversation.findFirst.mock.calls[1]![0] as { where: Record<string, unknown> }).where.channelId).toBe('n1');
  });
});
