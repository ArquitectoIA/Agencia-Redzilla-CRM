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
