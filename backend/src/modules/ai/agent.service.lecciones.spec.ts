import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';
import { buildAgentSystem } from './agent.prompts.js';
import { AiBudgetExceededError } from './ai-gateway.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';

/** La IA de atención usa las lecciones aprobadas, y «Corregir» rehace la propuesta con la frase de la persona (plan ia-aprende-de-verdad). */
const TURNO = { reply: 'Hola, ¿en qué te ayudo?', handoff: false, handoffReason: null, summary: 'Resumen', score: 10, qualification: [], tags: [] };
const DE_LA_IA = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };
const cfgBase = { name: 'Redzy', enabled: true, autoReply: true, trainingMode: false, replyDelaySeconds: 8, qualificationCriteria: [], instructions: '', knowledgeBase: '', tone: null };

function setup(f: { lessons?: string[]; pending?: Record<string, unknown> | null; gatewayError?: Error; lessonResult?: unknown } = {}) {
  const inbox = {
    findForSystem: vi.fn(async () => DE_LA_IA),
    recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
    sendAsAi: vi.fn(async () => ({ id: 'm1' })),
    updateForSystem: vi.fn(),
    get: vi.fn(async (id: string) => {
      if (id === 'ajeno') throw new NotFoundException('Conversación no encontrada');
      return { id };
    }),
  };
  const gateway = {
    bloqueada: vi.fn(async () => false),
    config: vi.fn(async () => cfgBase),
    run: vi.fn(async (..._a: unknown[]) => {
      if (f.gatewayError) throw f.gatewayError;
      return { data: TURNO, model: 'mock-small', text: 'Hola, te cuento con gusto.', isFallback: false, costUsd: 0 };
    }),
  };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) }, aiSuggestion: { update: vi.fn(async () => ({})) } };
  const tags = { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() };
  const suggestions = {
    create: vi.fn(async (_a: string, _c: string, i: Record<string, unknown>) => ({ id: 's2', ...i })),
    pending: vi.fn(async () => (f.pending === undefined ? { id: 's1', text: 'Texto viejo', source: 'BUTTON' } : f.pending)),
  };
  const lessons = { activeForPrompt: vi.fn(async () => f.lessons ?? []), addFromCorrection: vi.fn(async () => (f.lessonResult === undefined ? { id: 'l1' } : f.lessonResult)) };
  const identity = { findById: vi.fn(async () => null), updateFromAi: vi.fn() };
  const routing = { handoff: vi.fn() };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, identity as never, tags as never, {} as never, routing as never, { publish: vi.fn() } as never, { getJob: vi.fn(), add: vi.fn() } as never, suggestions as never, lessons as never, { record: vi.fn() } as never);
  const as = <T,>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { agent, inbox, gateway, suggestions, lessons, prisma, as };
}

const systemDe = (gateway: { run: { mock: { calls: unknown[][] } } }, n = 0) => (gateway.run.mock.calls[n]![1] as { system: string }).system;

describe('buildAgentSystem con lecciones', () => {
  const base = { config: cfgBase as never, accountName: 'Redzilla', tagCatalog: [] };
  it('con lecciones agrega la sección «Lecciones aprobadas por el equipo» con cada una (AC3)', () => {
    const s = buildAgentSystem({ ...base, lessons: ['Tutea al cliente', 'No prometas descuentos'] });
    expect(s).toContain('Lecciones aprobadas por el equipo');
    expect(s).toContain('- Tutea al cliente');
    expect(s).toContain('- No prometas descuentos');
  });
  it('las reglas fijas del texto mandan sobre las lecciones', () => {
    expect(buildAgentSystem({ ...base, lessons: ['Tutea'] })).toContain('mandan las reglas fijas');
  });
  it('sin lecciones, o con la lista vacía, el texto es exactamente el de antes (AC2)', () => {
    expect(buildAgentSystem({ ...base, lessons: [] })).toBe(buildAgentSystem(base));
    expect(buildAgentSystem(base)).not.toContain('Lecciones aprobadas');
  });
});

describe('La IA de atención recibe las lecciones activas de su cuenta', () => {
  it('al responder a un cliente (AC3)', async () => {
    const { agent, gateway, lessons } = setup({ lessons: ['Tutea al cliente'] });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(lessons.activeForPrompt).toHaveBeenCalledWith('acc-1');
    expect(systemDe(gateway)).toContain('- Tutea al cliente');
  });
  it('al sugerir con el botón y en la prueba del agente', async () => {
    const { agent, gateway, as } = setup({ lessons: ['Tutea al cliente'] });
    await as(() => agent.suggest('c1'));
    await as(() => agent.preview('Hola'));
    expect(systemDe(gateway, 0)).toContain('- Tutea al cliente');
    expect(systemDe(gateway, 1)).toContain('- Tutea al cliente');
  });
  it('sin lecciones activas el prompt no las menciona (AC2)', async () => {
    const { agent, gateway } = setup({ lessons: [] });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(systemDe(gateway)).not.toContain('Lecciones aprobadas');
  });
});

describe('«Corregir»', () => {
  it('rehace la propuesta con la frase, no envía nada al cliente y guarda la frase en la nueva (AC6)', async () => {
    const { agent, gateway, inbox, suggestions, prisma, as } = setup();
    const r = await as(() => agent.correct('c1', 'Más corto y sin signos de exclamación', false));
    // La corrección queda en la propuesta mala (la reemplazada), para que la IA de lecciones vea el error.
    expect(prisma.aiSuggestion.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { correction: 'Más corto y sin signos de exclamación' } });
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
    const mensajes = (gateway.run.mock.calls[0]![1] as { messages: { content: string }[] }).messages.map((m) => m.content).join('\n');
    expect(mensajes).toContain('Texto viejo');
    expect(mensajes).toContain('Más corto y sin signos de exclamación');
    expect(gateway.run.mock.calls[0]![0]).toMatchObject({ accountId: 'acc-1', task: 'SUGGEST' });
    expect(suggestions.create).toHaveBeenCalledWith('acc-1', 'c1', expect.objectContaining({ text: 'Hola, te cuento con gusto.', source: 'BUTTON', createdById: 'u1' }));
    expect(suggestions.create.mock.calls[0]![2]).not.toHaveProperty('correction');
    expect(r).toMatchObject({ id: 's2', text: 'Hola, te cuento con gusto.' });
  });
  it('solo crea una lección si se marcó (AC7)', async () => {
    const a = setup();
    await a.as(() => a.agent.correct('c1', 'Tutea', false));
    expect(a.lessons.addFromCorrection).not.toHaveBeenCalled();
    const b = setup();
    await b.as(() => b.agent.correct('c1', 'Tutea', true));
    expect(b.lessons.addFromCorrection).toHaveBeenCalledWith('acc-1', 'u1', 'Tutea', 's1');
  });
  it('avisa si la lección se creó o si ya existía (lessonCreated)', async () => {
    const nueva = setup();
    expect((await nueva.as(() => nueva.agent.correct('c1', 'Tutea', true))).lessonCreated).toBe(true);
    const repetida = setup({ lessonResult: null });
    expect((await repetida.as(() => repetida.agent.correct('c1', 'Tutea', true))).lessonCreated).toBe(false);
    const sinMarcar = setup();
    expect((await sinMarcar.as(() => sinMarcar.agent.correct('c1', 'Tutea', false))).lessonCreated).toBe(false);
  });
  it('el aviso de corrección se une al último mensaje del cliente: no quedan dos turnos seguidos del mismo rol', async () => {
    const { agent, gateway, as } = setup();
    await as(() => agent.correct('c1', 'Más corto', false));
    const mensajes = (gateway.run.mock.calls[0]![1] as { messages: { role: string; content: string }[] }).messages;
    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]!.role).toBe('user');
    expect(mensajes[0]!.content).toContain('Hola'); // lo que escribió el cliente sigue ahí
    expect(mensajes[0]!.content).toContain('Más corto');
    mensajes.forEach((m, i) => i && expect(m.role).not.toBe(mensajes[i - 1]!.role));
  });
  it('sin propuesta pendiente, o en un chat que la persona no ve, da 404', async () => {
    const sin = setup({ pending: null });
    await expect(sin.as(() => sin.agent.correct('c1', 'x', false))).rejects.toBeInstanceOf(NotFoundException);
    const ajeno = setup();
    await expect(ajeno.as(() => ajeno.agent.correct('ajeno', 'x', false))).rejects.toBeInstanceOf(NotFoundException);
  });
  it('sin presupuesto no cambia nada y avisa claro (AC10)', async () => {
    const { agent, suggestions, as } = setup({ gatewayError: new AiBudgetExceededError() });
    await expect(as(() => agent.correct('c1', 'x', true))).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(suggestions.create).not.toHaveBeenCalled();
  });
});
