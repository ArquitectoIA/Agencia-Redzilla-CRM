import { AutomationsEngine } from './automations.engine.js';

describe('AutomationsEngine.matchesTrigger', () => {
  const ctx = { accountId: 'a', messageText: 'Hola, ¿cuál es el PRECIO del plan?' };

  it('palabras clave sin importar mayúsculas', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED', keywords: ['precio'] }, 'MESSAGE_RECEIVED', ctx)).toBe(true);
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED', keywords: ['envío'] }, 'MESSAGE_RECEIVED', ctx)).toBe(false);
  });

  it('sin palabras clave aplica a cualquier mensaje', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'MESSAGE_RECEIVED' }, 'MESSAGE_RECEIVED', ctx)).toBe(true);
  });

  it('no mezcla tipos de disparador', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'TAG_ADDED' }, 'MESSAGE_RECEIVED', ctx)).toBe(false);
  });

  it('filtra por etiqueta y por etapa', () => {
    expect(AutomationsEngine.matchesTrigger({ type: 'TAG_ADDED', tagName: 'VIP' }, 'TAG_ADDED', { accountId: 'a', tagName: 'VIP' })).toBe(true);
    expect(AutomationsEngine.matchesTrigger({ type: 'STAGE_CHANGED', stageName: 'Ganado' }, 'STAGE_CHANGED', { accountId: 'a', stageName: 'Propuesta' })).toBe(false);
  });
});

describe('AutomationsEngine: acción «Enviar plantilla»', () => {
  function run(result: { sent: boolean; reason?: string }) {
    const sendTemplateForSystem = vi.fn().mockResolvedValue(result);
    const engine = Object.create(AutomationsEngine.prototype) as AutomationsEngine;
    Object.assign(engine, { inbox: { sendTemplateForSystem } });
    const node = { id: 'n1', data: { kind: 'action', action: 'send_template', templateName: 'aviso', templateLanguage: 'es' } };
    const out = (engine as unknown as { execute(n: unknown, c: unknown): Promise<string> }).execute(node, { accountId: 'a', conversationId: 'c1' });
    return { out, sendTemplateForSystem };
  }

  it('envía por la bandeja con el idioma elegido', async () => {
    const { out, sendTemplateForSystem } = run({ sent: true });
    expect(await out).toBe('plantilla enviada');
    expect(sendTemplateForSystem).toHaveBeenCalledWith('a', 'c1', 'aviso', 'es');
  });

  it('si no se envía deja el motivo en el historial', async () => {
    expect(await run({ sent: false, reason: 'varios datos' }).out).toBe('plantilla no enviada: varios datos');
  });
});

describe('AutomationsEngine: lo que hace un flujo queda anotado con el flujo (G2)', () => {
  const origen = { kind: 'AUTOMATION', sourceId: 'f1', sourceName: 'Bienvenida' };
  const correr = (data: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const tags = { tagPersonByNames: vi.fn() };
    const pipeline = { moveByStageName: vi.fn() };
    const engine = Object.create(AutomationsEngine.prototype) as AutomationsEngine;
    Object.assign(engine, { tags, pipeline, prisma: { opportunity: { findFirst: vi.fn(async () => ({ id: 'o1' })) } }, ...extra });
    const node = { id: 'n1', data: { kind: 'action', ...data } };
    const ctx = { accountId: 'a', personId: 'p1', conversationId: 'c1' };
    return { tags, pipeline, run: (engine as unknown as { execute(n: unknown, c: unknown, o: unknown): Promise<string> }).execute(node, ctx, origen) };
  };

  it('la etiqueta que pone va como automática, no como IA', async () => {
    const { tags, run } = correr({ action: 'add_tag', tagName: 'VIP' });
    await run;
    expect(tags.tagPersonByNames).toHaveBeenCalledWith('a', 'p1', ['VIP'], undefined, origen);
  });

  it('el cambio de etapa que hace va como automático', async () => {
    const { pipeline, run } = correr({ action: 'move_stage', stageName: 'Propuesta' });
    await run;
    expect(pipeline.moveByStageName).toHaveBeenCalledWith('a', 'o1', 'Propuesta', origen);
  });
});

describe('AutomationsEngine.continueRun: pone el flujo como origen de lo que hace (G2)', () => {
  it('una etiqueta puesta por un flujo real llega como automática con el id y el nombre de ese flujo, no como IA', async () => {
    const graph = { nodes: [{ id: 'n1', data: { kind: 'action', action: 'add_tag', tagName: 'VIP' } }], edges: [] };
    const prisma = {
      automationRun: {
        findUniqueOrThrow: vi.fn(async () => ({ id: 'r1', automationId: 'f1', log: [], automation: { graph, name: 'Bienvenida' } })),
        update: vi.fn(async () => ({})),
      },
    };
    const tags = { tagPersonByNames: vi.fn(async () => []) };
    const engine = Object.create(AutomationsEngine.prototype) as AutomationsEngine;
    Object.assign(engine, { prisma, tags });
    await engine.continueRun('r1', 'n1', { accountId: 'a', personId: 'p1' });
    expect(tags.tagPersonByNames).toHaveBeenCalledWith('a', 'p1', ['VIP'], undefined, { kind: 'AUTOMATION', sourceId: 'f1', sourceName: 'Bienvenida' });
  });
});
