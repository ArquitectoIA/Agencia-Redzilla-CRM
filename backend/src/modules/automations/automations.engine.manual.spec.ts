import { AutomationsEngine } from './automations.engine.js';

/** Ejecutar un flujo a mano sobre una conversación (lo usan los recordatorios programados). */
const grafo = { nodes: [{ id: 'n0', position: { x: 0, y: 0 }, data: { kind: 'trigger' } }, { id: 'n1', position: { x: 0, y: 0 }, data: { kind: 'action', action: 'internal_note', text: 'hola' } }], edges: [{ id: 'e', source: 'n0', target: 'n1' }] };

function setup(f: { automation?: Record<string, unknown> | null; conversation?: Record<string, unknown> | null; runStatus?: string; log?: unknown[] } = {}) {
  const runCreate = vi.fn(async (_a: Record<string, unknown>) => ({ id: 'run1' }));
  const prisma = {
    automation: {
      findFirst: vi.fn(async () => (f.automation === undefined ? { id: 'a1', isActive: true, graph: grafo } : f.automation)),
      update: vi.fn(async (_a: Record<string, unknown>) => ({})),
    },
    conversation: { findFirst: vi.fn(async () => (f.conversation === undefined ? { personId: 'p1' } : f.conversation)) },
    automationRun: { create: runCreate, findUniqueOrThrow: vi.fn(async () => ({ status: f.runStatus ?? 'COMPLETED', log: f.log ?? [] })) },
  };
  const engine = new AutomationsEngine(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const continueRun = vi.spyOn(engine, 'continueRun').mockResolvedValue(undefined);
  return { engine, prisma, continueRun, runCreate };
}

describe('Ejecutar un flujo a mano', () => {
  it('crea la ejecución y sigue desde el paso que viene después del inicio, con la persona de la conversación', async () => {
    const { engine, continueRun, runCreate, prisma } = setup();
    expect(await engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: true });
    expect(runCreate.mock.calls[0][0]).toEqual({ data: { accountId: 'acc-1', automationId: 'a1', conversationId: 'c1' } });
    expect(continueRun).toHaveBeenCalledWith('run1', 'n1', { accountId: 'acc-1', conversationId: 'c1', personId: 'p1' });
    expect(prisma.automation.update).toHaveBeenCalled();
  });

  it('no corre un flujo desactivado, borrado ni sin inicio, ni sobre una conversación que ya no existe', async () => {
    expect(await setup({ automation: { id: 'a1', isActive: false, graph: grafo } }).engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'El flujo está desactivado' });
    expect(await setup({ automation: null }).engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'El flujo ya no existe' });
    expect(await setup({ automation: { id: 'a1', isActive: true, graph: { nodes: [], edges: [] } } }).engine.runManually('acc-1', 'a1', 'c1')).toMatchObject({ ok: false });
    expect(await setup({ conversation: null }).engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'La conversación ya no existe' });
  });

  it('si el flujo se detiene con un error, lo devuelve con el motivo del último paso', async () => {
    const { engine } = setup({ runStatus: 'FAILED', log: [{ node: 'n1', result: 'error: la plantilla no existe' }] });
    expect(await engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'El flujo se detuvo: la plantilla no existe' });
  });

  it('un flujo que queda en espera cuenta como bien lanzado', async () => {
    expect(await setup({ runStatus: 'WAITING' }).engine.runManually('acc-1', 'a1', 'c1')).toEqual({ ok: true });
  });
});

describe('Ejecutar un flujo de primer contacto', () => {
  it('sale bien cuando la plantilla se envió, aunque el flujo quede en espera', async () => {
    expect(await setup({ log: [{ node: 'n1', result: 'plantilla enviada' }] }).engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: true });
    expect(await setup({ runStatus: 'WAITING', log: [{ node: 'n1', result: 'plantilla enviada' }] }).engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: true });
  });

  it('si la plantilla salió y un paso posterior falló, no es un fallo: lo devuelve como aviso', async () => {
    const { engine } = setup({ runStatus: 'FAILED', log: [{ node: 'n1', result: 'plantilla enviada' }, { node: 'n2', result: 'error: sin conexión' }] });
    expect(await engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: true, aviso: 'El flujo se detuvo: sin conexión' });
  });

  it('una plantilla que no salió es un fallo, aunque el flujo siga', async () => {
    const { engine } = setup({ log: [{ node: 'n1', result: 'plantilla no enviada: no está aprobada' }] });
    expect(await engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'no está aprobada' });
  });

  it('si terminó sin enviar ninguna plantilla, lo dice', async () => {
    const { engine } = setup({ log: [{ node: 'n1', result: 'nota creada' }] });
    expect(await engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: false, reason: 'El flujo terminó sin enviar ninguna plantilla' });
  });
});
