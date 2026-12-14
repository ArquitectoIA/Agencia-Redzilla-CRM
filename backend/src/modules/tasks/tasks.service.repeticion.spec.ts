import { TenantContext } from '../../common/context/tenant-context.js';
import { TasksService, siguienteFecha } from './tasks.service.js';

/** Tareas que se repiten, foto y canal del contacto en la agenda, y cumplimiento. */
const como = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc', role: 'OWNER', isPlatformAdmin: false }, fn);
const base = { id: 't1', accountId: 'acc', assigneeId: 'u2', title: 'Llamar', dueAt: new Date('2026-12-01T15:00:00Z'), status: 'OPEN', notes: 'Preguntar por el plan', priority: 'ALTA', repeat: 'SEMANAL' };

function setup(tarea: Record<string, unknown>, tomadas = 1) {
  const create = vi.fn(async (a: Record<string, any>) => ({ id: 't2', ...a.data }));
  const update = vi.fn(async (a: Record<string, any>) => ({ ...tarea, ...a.data }));
  const updateMany = vi.fn(async () => ({ count: tomadas }));
  const service = new TasksService(
    { task: { create, update, updateMany, findFirst: vi.fn(async () => tarea) } } as never,
    { toAccount: vi.fn() } as never,
    { publish: vi.fn() } as never,
    {} as never,
    {} as never,
  );
  return { service, create };
}

describe('tareas que se repiten', () => {
  afterEach(() => vi.useRealTimers());

  it('al marcarla como hecha nace la siguiente, con sus notas, prioridad y responsable', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T16:00:00Z') });
    const { service, create } = setup(base);
    await como(() => service.complete('t1'));
    expect(create.mock.calls[0]![0].data).toMatchObject({ title: 'Llamar', assigneeId: 'u2', notes: 'Preguntar por el plan', priority: 'ALTA', repeat: 'SEMANAL', dueAt: new Date('2026-12-08T15:00:00Z') });
  });

  it('descartarla, cerrarla dos veces o que no se repita no crea otra', async () => {
    const descartada = setup(base);
    await como(() => descartada.service.complete('t1', 'DISMISSED'));
    const repetida = setup(base, 0);
    await como(() => repetida.service.complete('t1'));
    const unica = setup({ ...base, repeat: null });
    await como(() => unica.service.complete('t1'));
    for (const caso of [descartada, repetida, unica]) expect(caso.create).not.toHaveBeenCalled();
  });

  it('salta las fechas que ya pasaron y respeta los meses cortos', () => {
    expect(siguienteFecha(new Date('2026-11-03T15:00:00Z'), 'SEMANAL', new Date('2026-12-01T16:00:00Z'))).toEqual(new Date('2026-12-08T15:00:00Z'));
    expect(siguienteFecha(new Date('2027-01-31T15:00:00Z'), 'MENSUAL', new Date('2027-01-31T16:00:00Z'))).toEqual(new Date('2027-02-28T15:00:00Z'));
    expect(siguienteFecha(new Date('2027-01-31T15:00:00Z'), 'MENSUAL', new Date('2027-03-01T00:00:00Z'))).toEqual(new Date('2027-03-31T15:00:00Z'));
  });
});

describe('recuperar una tarea cerrada por error', () => {
  const armar = (tarea: Record<string, unknown>, otraSiguiente = 0) => {
    const update = vi.fn(async (a: Record<string, any>) => ({ ...tarea, ...a.data }));
    const service = new TasksService({ task: { update, findFirst: vi.fn(async () => tarea), count: vi.fn(async () => otraSiguiente) } } as never, { toAccount: vi.fn() } as never, {} as never, {} as never, {} as never);
    return { service, update };
  };

  it('vuelve a pendientes y, si era repetida y ya estaba hecha, sin repetición para no duplicarla', async () => {
    const hecha = armar({ ...base, status: 'DONE' });
    await como(() => hecha.service.reopen('t1'));
    expect(hecha.update.mock.calls[0]![0].data).toMatchObject({ status: 'OPEN', completedAt: null, repeat: null });
    const descartada = armar({ ...base, status: 'DISMISSED' });
    await como(() => descartada.service.reopen('t1'));
    expect(descartada.update.mock.calls[0]![0].data.repeat).toBeUndefined();
  });

  it('no pisa la siguiente acción nueva de la conversación y una abierta se deja igual', async () => {
    const vieja = armar({ ...base, status: 'DISMISSED', isNextAction: true, conversationId: 'c1' }, 1);
    await como(() => vieja.service.reopen('t1'));
    expect(vieja.update.mock.calls[0]![0].data.isNextAction).toBe(false);
    const abierta = armar(base);
    await como(() => abierta.service.reopen('t1'));
    expect(abierta.update).not.toHaveBeenCalled();
  });

  it('el asesor no recupera las de otra persona', async () => {
    const ajena = armar({ ...base, status: 'DONE' });
    await expect(TenantContext.run({ userId: 'u9', accountId: 'acc', role: 'ADVISOR', isPlatformAdmin: false }, () => ajena.service.reopen('t1'))).rejects.toThrow('No es tu seguimiento');
  });
});

describe('la agenda', () => {
  it('cada tarea trae la foto y el canal de su contacto', async () => {
    const fichasBreves = vi.fn(async () => [{ id: 'p1', avatarUrl: '/foto.png', canal: 'INSTAGRAM' }]);
    const service = new TasksService(
      { task: { findMany: vi.fn(async () => [{ id: 't1', personId: 'p1', person: { id: 'p1', name: 'Ana' } }, { id: 't2', personId: null, person: null }]) } } as never,
      {} as never,
      {} as never,
      { fichasBreves } as never,
      {} as never,
    );
    const tareas = await como(() => service.list({ bucket: 'open' }));
    expect(fichasBreves).toHaveBeenCalledWith('acc', ['p1']);
    expect(tareas.map((t) => t.person)).toEqual([{ id: 'p1', name: 'Ana', avatarUrl: '/foto.png', canal: 'INSTAGRAM' }, null]);
  });

  it('el cumplimiento mira solo la cuenta y el periodo, sin las descartadas', async () => {
    const findMany = vi.fn(async (_a: Record<string, any>) => []);
    const service = new TasksService({ task: { findMany } } as never, {} as never, {} as never, {} as never, {} as never);
    await como(async () => service.compliance('2026-12-07T05:00:00Z', '2026-12-14T05:00:00Z'));
    expect(findMany.mock.calls[0]![0].where).toEqual({ accountId: 'acc', status: { not: 'DISMISSED' }, dueAt: { gte: new Date('2026-12-07T05:00:00Z'), lt: new Date('2026-12-14T05:00:00Z') } });
  });
});

describe('descartar con motivo, aprobación e historial', () => {
  const armar = (tarea: Record<string, unknown>) => {
    const update = vi.fn(async (a: Record<string, any>) => ({ ...tarea, ...a.data }));
    const service = new TasksService({ task: { update, findFirst: vi.fn(async () => tarea) } } as never, { toAccount: vi.fn() } as never, {} as never, {} as never, {} as never);
    return { service, data: () => update.mock.calls[0]![0].data };
  };
  const asesor = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u2', accountId: 'acc', role: 'ADVISOR', isPlatformAdmin: false }, fn);

  it('el asesor solo pide descartar: la tarea sigue abierta con su motivo', async () => {
    const caso = armar(base);
    await asesor(() => caso.service.complete('t1', 'DISMISSED', 'Duplicada'));
    expect(caso.data()).toMatchObject({ discardReason: 'Duplicada', discardRequestedAt: expect.any(Date) });
    expect(caso.data()).not.toHaveProperty('status');
    expect(caso.data().history.at(-1)).toMatchObject({ accion: 'pidio-descartar', por: 'u2', detalle: 'Duplicada' });
  });

  it('el gerente aprueba (se descarta con el motivo pedido) o la deja pendiente', async () => {
    const pedida = { ...base, discardRequestedAt: new Date(), discardReason: 'No responde' };
    const aprobada = armar(pedida);
    await como(() => aprobada.service.complete('t1', 'DISMISSED'));
    expect(aprobada.data()).toMatchObject({ status: 'DISMISSED', discardReason: 'No responde', discardRequestedAt: null });
    const rechazada = armar(pedida);
    await como(() => rechazada.service.rechazarDescarte('t1'));
    expect(rechazada.data()).toMatchObject({ discardRequestedAt: null, discardReason: null });
  });

  it('cada cambio queda anotado: qué cambió, el resultado y si se fijó; sin cambios no anota', async () => {
    const caso = armar({ ...base, status: 'DONE', pinned: false, outcome: null });
    await como(() => caso.service.update('t1', { title: 'Llamar', priority: 'BAJA', outcome: 'Venta cerrada', pinned: true }));
    expect(caso.data().history.map((h: any) => [h.accion, h.detalle])).toEqual([['cambio', 'prioridad'], ['resultado', 'Venta cerrada'], ['fijada', null]]);
    const igual = armar(base);
    await como(() => igual.service.update('t1', { title: 'Llamar', dueAt: '2026-12-01T15:00:00.000Z', kind: 'SEGUIMIENTO', team: 'OTROS' }));
    expect(igual.data().history).toBeUndefined();
  });

  it('guarda como mucho los últimos 50 cambios', async () => {
    const caso = armar({ ...base, repeat: null, history: Array.from({ length: 50 }, (_, i) => ({ accion: String(i) })) });
    await como(() => caso.service.complete('t1'));
    expect(caso.data().history).toHaveLength(50);
    expect(caso.data().history.at(-1).accion).toBe('hecha');
  });
});

describe('otra cuenta no toca estas tareas', () => {
  it('recuperar o rechazar el descarte de una tarea ajena responde «no encontrada»', async () => {
    const update = vi.fn();
    // La tarea es de «acc»; quien pregunta es de «otra».
    const findFirst = vi.fn(async ({ where }: { where: { accountId: string } }) => (where.accountId === 'acc' ? base : null));
    const service = new TasksService({ task: { update, findFirst } } as never, {} as never, {} as never, {} as never, {} as never);
    const ajeno = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u9', accountId: 'otra', role: 'OWNER', isPlatformAdmin: false }, fn);
    await expect(ajeno(() => service.reopen('t1'))).rejects.toThrow('Seguimiento no encontrado');
    await expect(ajeno(() => service.rechazarDescarte('t1'))).rejects.toThrow('Seguimiento no encontrado');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('la lista de lo cerrado', () => {
  it('trae las últimas en cerrarse, no las de fecha más lejana', async () => {
    const findMany = vi.fn(async () => []);
    const service = new TasksService({ task: { findMany } } as never, {} as never, {} as never, {} as never, {} as never);
    await como(() => service.list({ bucket: 'done' }));
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { completedAt: 'desc' }, take: 200 }));
  });
});
