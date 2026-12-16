import { AutomationsEngine } from './automations.engine.js';
import { buttonReplyId, graphSchema, parseButtonReplyId } from './automation.types.js';

/** E2 · Preguntar: el flujo manda botones, espera, guarda la respuesta y sigue por un solo camino. */
const pos = { x: 0, y: 0 };
const nota = (id: string, text: string) => ({ id, position: pos, data: { kind: 'action', action: 'internal_note', text } });
const grafo = {
  nodes: [
    { id: 't', position: pos, data: { kind: 'trigger' } },
    { id: 'q', position: pos, data: { kind: 'question', text: '¿Qué te interesa?', buttons: [{ id: 'b1', title: 'Casas' }, { id: 'b2', title: 'Apartamentos' }], field: 'interes', timeoutMinutes: 30 } },
    nota('n1', 'eligió casas'),
    nota('n2', 'eligió apartamentos'),
    nota('n3', 'no respondió'),
  ],
  edges: [
    { id: 'e0', source: 't', target: 'q' },
    { id: 'e1', source: 'q', target: 'n1', sourceHandle: 'btn:b1' },
    { id: 'e2', source: 'q', target: 'n2', sourceHandle: 'btn:b2' },
    { id: 'e3', source: 'q', target: 'n3', sourceHandle: 'timeout' },
  ],
};

type Run = { id: string; accountId: string; conversationId: string; status: string; log: unknown[]; awaitingNodeId: string | null; pending: unknown; automation: { graph: unknown } };

const setupGraph: { current: unknown } = { current: grafo };
function setup(opts: { windowOpen?: boolean; saved?: boolean; sendSlow?: boolean } = {}) {
  const runs = new Map<string, Run>();
  runs.set('run1', { id: 'run1', accountId: 'acc-1', conversationId: 'c1', status: 'RUNNING', log: [], awaitingNodeId: null, pending: null, automation: { graph: grafo } });
  const match = (r: Run, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'not' in (v as object) ? (r as never)[k] !== (v as { not: unknown }).not : (r as never)[k] === v));
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ planVenceEl: null })) },
    automation: { findMany: vi.fn(async () => []), findFirst: vi.fn(), update: vi.fn(async () => ({})) },
    conversation: { findFirst: vi.fn(async () => ({ personId: 'p1' })) },
    automationRun: {
      create: vi.fn(async () => {
        runs.get('run1')!.automation = { graph: setupGraph.current };
        return { id: 'run1' };
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => structuredClone(runs.get(where.id))),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (runs.has(where.id) ? { accountId: runs.get(where.id)!.accountId } : null)),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => structuredClone([...runs.values()].find((r) => match(r, where)) ?? null)),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        Object.assign(runs.get(where.id)!, data);
        return {};
      }),
      // Igual que la base: la condición y el cambio son una sola operación.
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const r = [...runs.values()].find((x) => match(x, where));
        if (!r) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      }),
    },
  };
  const notes: string[] = [];
  const inbox = {
    sendQuestionForSystem: vi.fn(async (_a: string, _c: string, input: { text: string; buttons: { id: string; title: string }[] }) => {
      if (opts.sendSlow) await new Promise((r) => setTimeout(r, 5));
      return opts.windowOpen === false ? { sent: false as const, reason: 'La ventana de 24 h cerró: los botones solo se envían dentro de ella' } : { sent: true as const, messageId: 'm1', ...input };
    }),
    sendTemplateForSystem: vi.fn(async () => ({ sent: true as const })),
    addSystemNote: vi.fn(async (_a: string, _c: string, t: string) => void notes.push(t)),
  };
  const queue = { add: vi.fn(async () => ({})), remove: vi.fn(async () => 1) };
  const identity = { setCustomField: vi.fn(async () => opts.saved !== false) };
  const engine = new AutomationsEngine(prisma as never, {} as never, inbox as never, {} as never, {} as never, {} as never, queue as never, {} as never, identity as never);
  const ctx = { accountId: 'acc-1', conversationId: 'c1', personId: 'p1' };
  return { engine, runs, prisma, inbox, queue, identity, notes, ctx };
}
const tap = (accountId: string, runId: string, buttonId: string, nodeId = 'q') => ({ accountId, payload: { conversationId: 'c1', personId: 'p1', body: 'x', messageId: 'in1', chosenId: buttonReplyId(runId, nodeId, buttonId) } });

describe('Preguntar: enviar y esperar', () => {
  it('manda el texto con sus botones (cada id dice a qué ejecución contesta), deja el flujo esperando y programa el tiempo límite', async () => {
    const { engine, inbox, runs, queue, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    expect(inbox.sendQuestionForSystem).toHaveBeenCalledWith('acc-1', 'c1', { text: '¿Qué te interesa?', buttons: [{ id: 'rz:q:run1:q:b1', title: 'Casas' }, { id: 'rz:q:run1:q:b2', title: 'Apartamentos' }] });
    expect(runs.get('run1')).toMatchObject({ status: 'WAITING', awaitingNodeId: 'q' });
    expect(queue.add).toHaveBeenCalledWith('question-timeout', { runId: 'run1', nodeId: 'q' }, expect.objectContaining({ delay: 30 * 60_000 }));
  });

  it('con la ventana de 24 h cerrada no hay nada que esperar: sigue por «no respondió» y lo anota', async () => {
    const { engine, runs, notes, queue, ctx } = setup({ windowOpen: false });
    await engine.continueRun('run1', 'q', ctx);
    expect(notes).toEqual(['⚙️ no respondió']);
    expect(runs.get('run1')).toMatchObject({ status: 'COMPLETED', awaitingNodeId: null });
    expect(JSON.stringify(runs.get('run1')!.log)).toContain('pregunta no enviada: La ventana de 24 h cerró');
    expect(queue.add).not.toHaveBeenCalled();
  });
});

describe('Preguntar: la respuesta', () => {
  it('un botón sigue por su camino y guarda lo que eligió en el campo del contacto (con la cuenta explícita)', async () => {
    const { engine, runs, identity, notes, queue, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    await engine.onMessage(tap('acc-1', 'run1', 'b2') as never);
    expect(identity.setCustomField).toHaveBeenCalledWith('acc-1', 'p1', 'interes', 'Apartamentos');
    expect(notes).toEqual(['⚙️ eligió apartamentos']);
    expect(runs.get('run1')).toMatchObject({ status: 'COMPLETED', awaitingNodeId: null });
    expect(queue.remove).toHaveBeenCalledWith('qt_run1_q');
  });

  it('escribir otra cosa en vez de tocar un botón sigue como «no respondió» y no guarda nada', async () => {
    const { engine, identity, notes, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    await engine.onMessage({ accountId: 'acc-1', payload: { conversationId: 'c1', personId: 'p1', body: 'mejor llámame', messageId: 'in2' } } as never);
    expect(notes).toEqual(['⚙️ no respondió']);
    expect(identity.setCustomField).not.toHaveBeenCalled();
  });

  it('el tiempo límite sigue por «no respondió»', async () => {
    const { engine, notes, identity, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    expect(await engine.questionTimeout(undefined, 'run1', 'q')).toBe(true);
    expect(notes).toEqual(['⚙️ no respondió']);
    expect(identity.setCustomField).not.toHaveBeenCalled();
  });

  it('el toque y el tiempo límite casi a la vez: el flujo sigue por un solo camino', async () => {
    for (const orden of ['toque primero', 'tiempo primero'] as const) {
      const { engine, notes, ctx } = setup();
      await engine.continueRun('run1', 'q', ctx);
      const toque = () => engine.onMessage(tap('acc-1', 'run1', 'b1') as never);
      const tiempo = () => engine.questionTimeout(undefined, 'run1', 'q');
      await Promise.all(orden === 'toque primero' ? [toque(), tiempo()] : [tiempo(), toque()]);
      expect(notes).toHaveLength(1);
    }
  });

  it('un segundo toque (o uno tardío, después del tiempo límite) no hace nada', async () => {
    const { engine, notes, identity, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    await engine.onMessage(tap('acc-1', 'run1', 'b1') as never);
    await engine.onMessage(tap('acc-1', 'run1', 'b2') as never);
    expect(await engine.questionTimeout(undefined, 'run1', 'q')).toBe(false);
    expect(notes).toEqual(['⚙️ eligió casas']);
    expect(identity.setCustomField).toHaveBeenCalledTimes(1);
  });

  it('el toque de otra cuenta o de otra pregunta no mueve este flujo', async () => {
    const { engine, runs, notes, ctx } = setup();
    await engine.continueRun('run1', 'q', ctx);
    await engine.onMessage(tap('acc-2', 'run1', 'b1') as never);
    await engine.onMessage(tap('acc-1', 'run1', 'b1', 'otra-pregunta') as never);
    await engine.onMessage(tap('acc-1', 'run1', 'inventado') as never);
    expect(notes).toEqual([]);
    expect(runs.get('run1')).toMatchObject({ status: 'WAITING', awaitingNodeId: 'q' });
  });

  it('si el dato no se pudo guardar, el flujo sigue igual y queda anotado', async () => {
    const { engine, runs, notes, ctx } = setup({ saved: false });
    await engine.continueRun('run1', 'q', ctx);
    await engine.onMessage(tap('acc-1', 'run1', 'b1') as never);
    expect(notes).toEqual(['⚙️ eligió casas']);
    expect(JSON.stringify(runs.get('run1')!.log)).toContain('no se pudo guardar en «interes»');
  });
});

describe('Preguntar: lo que se acepta', () => {
  const nodo = (data: Record<string, unknown>) => graphSchema.safeParse({ nodes: [{ id: 'q', position: pos, data: { kind: 'question', text: 'Hola', field: 'x', timeoutMinutes: 10, ...data } }], edges: [] }).success;
  it('de 1 a 3 botones, título de hasta 20 caracteres y distinto en cada uno; el tiempo cabe en la ventana de 24 h', () => {
    expect(nodo({ buttons: [{ id: 'b1', title: 'Sí' }] })).toBe(true);
    expect(nodo({ buttons: [] })).toBe(false);
    expect(nodo({ buttons: ['a', 'b', 'c', 'd'].map((x) => ({ id: x, title: x })) })).toBe(false);
    expect(nodo({ buttons: [{ id: 'b1', title: 'x'.repeat(21) }] })).toBe(false);
    expect(nodo({ buttons: [{ id: 'b1', title: 'Sí' }, { id: 'b2', title: 'sí' }] })).toBe(false);
    expect(nodo({ buttons: [{ id: 'b1', title: 'Sí' }], text: 'x'.repeat(1025) })).toBe(false);
    expect(nodo({ buttons: [{ id: 'b1', title: 'Sí' }], timeoutMinutes: 1441 })).toBe(false);
  });
  it('el id del botón se arma y se lee de vuelta', () => {
    expect(parseButtonReplyId(buttonReplyId('r1', 'nodo-2', 'b3'))).toEqual({ runId: 'r1', nodeId: 'nodo-2', buttonId: 'b3' });
    expect(parseButtonReplyId('otro-id')).toBeNull();
    expect(parseButtonReplyId(undefined)).toBeNull();
  });
});

describe('Preguntar justo después de la plantilla, en «Iniciar con un flujo»', () => {
  it('la plantilla sale, la pregunta no puede (la persona no ha escrito) y el flujo sigue por «no respondió» sin fallar', async () => {
    const g = {
      nodes: [
        { id: 't', position: pos, data: { kind: 'trigger' } },
        { id: 'p', position: pos, data: { kind: 'action', action: 'send_template', templateName: 'saludo', templateLanguage: 'es' } },
        grafo.nodes[1],
        nota('n3', 'no respondió'),
      ],
      edges: [{ id: 'e0', source: 't', target: 'p' }, { id: 'e1', source: 'p', target: 'q' }, { id: 'e3', source: 'q', target: 'n3', sourceHandle: 'timeout' }],
    };
    setupGraph.current = g;
    try {
      const { engine, prisma, notes } = setup({ windowOpen: false });
      (prisma.automation.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'a1', isActive: true, graph: g });
      expect(await engine.runFirstContact('acc-1', 'a1', 'c1')).toEqual({ ok: true });
      expect(notes).toEqual(['⚙️ no respondió']);
    } finally {
      setupGraph.current = grafo;
    }
  });
});
