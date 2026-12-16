import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';
import { toChatHistory } from './agent.prompts.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { MockProvider } from './providers/mock.provider.js';

/**
 * U2: la ficha solo muestra frases que dijo el cliente. La cita que devuelve cualquier IA se comprueba contra sus
 * mensajes, y el texto interno («[Contexto del CRM]…») no se guarda ni se le envía.
 */
const CONTEXTO = 'Nombre conocido: Ana\nPrecalificación ya obtenida: [{"key":"ciudad","quote":"Pasto"}]\nOrigen: directo';
const entra = (body: string) => ({ type: 'TEXT', direction: 'INBOUND', body });
const sale = (body: string) => ({ type: 'TEXT', direction: 'OUTBOUND', body });

type Dato = { key: string; answer: string; quote: string };

async function guardar(turno: Record<string, unknown>, mensajes: unknown[], previa: Dato[] = []) {
  const turn = { reply: 'Hola', handoff: false, handoffReason: null, summary: 'Resumen', score: 10, qualification: [], tags: [], ...turno };
  const conv = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: previa }, referral: null };
  const inbox = { findForSystem: vi.fn(async () => conv), recentMessages: vi.fn(async () => mensajes), sendAsAi: vi.fn(), updateForSystem: vi.fn() };
  const identity = { findById: vi.fn(async () => ({ qualification: previa })), updateFromAi: vi.fn() };
  const gateway = { bloqueada: vi.fn(async () => false), config: vi.fn(async () => ({ autoReply: true })), run: vi.fn(async () => ({ data: turn, model: 'mock' })) };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, identity as never, { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() } as never, {} as never, { handoff: vi.fn() } as never, { publish: vi.fn() } as never, {} as never, {} as never, { activeForPrompt: async () => [] } as never, { record: vi.fn() } as never);
  await agent.runTurn('acc-1', 'c1', 'reply');
  const guardado = identity.updateFromAi.mock.calls[0][1] as { summary: string; qualification: Dato[] };
  return { ...guardado, inbox };
}

const cita = (quote: string, answer = 'Cali', key = 'ciudad') => ({ key, answer, quote });

describe('Precalificación con frases reales', () => {
  it('guarda la cita que el cliente sí escribió, aunque cambien tildes, mayúsculas o comillas', async () => {
    const r = await guardar({ qualification: [cita('«Estoy en Medellin»', 'Medellín')] }, [entra('Hola, estoy en Medellín.')]);
    expect(r.qualification[0]).toMatchObject({ answer: 'Medellín', quote: 'Estoy en Medellin', source: 'ai' });
  });

  it('acepta una cita que une dos mensajes seguidos del cliente', async () => {
    const r = await guardar({ qualification: [cita('Hola soy de Cali')] }, [entra('Hola'), entra('soy de Cali')]);
    expect(r.qualification[0].quote).toBe('Hola soy de Cali');
  });

  it.each([
    ['inventada', 'Vivo en Cali hace años'],
    ['del asesor', 'Enviamos a Cali'],
    ['del texto interno', `[Contexto del CRM]\n${CONTEXTO}`],
    ['de la precalificación que ya se le había pasado', 'Nombre conocido: Ana'],
    ['un pedazo de otra palabra', 'cali'],
  ])('una cita %s se guarda vacía y el dato se conserva', async (_nombre, quote) => {
    const r = await guardar({ qualification: [cita(quote)] }, [sale('Enviamos a Cali'), entra('Quiero calidad')]);
    expect(r.qualification[0]).toMatchObject({ answer: 'Cali', quote: '' });
  });

  it('una cita vacía no pisa la buena anterior del mismo dato', async () => {
    const r = await guardar({ qualification: [cita('inventada')] }, [entra('ok')], [cita('soy de Cali')]);
    expect(r.qualification[0].quote).toBe('soy de Cali');
  });

  it('si la respuesta cambia, no arrastra la cita vieja', async () => {
    const r = await guardar({ qualification: [cita('inventada', 'Pasto')] }, [entra('ok')], [cita('soy de Cali')]);
    expect(r.qualification[0]).toMatchObject({ answer: 'Pasto', quote: '' });
  });

  it('al guardar, limpia las citas viejas que tenían texto interno', async () => {
    const r = await guardar({}, [entra('ok')], [cita(`[Contexto del CRM]\nNombre conocido: Ana`)]);
    expect(r.qualification[0].quote).toBe('');
  });

  it('el resumen y la respuesta salen sin texto interno', async () => {
    const r = await guardar(
      { summary: 'Pregunta precios. Último mensaje: «[Contexto del CRM]\nNombre conocido: Ana».', reply: `[Contexto del CRM]\n${CONTEXTO}\n[Fin del contexto]\n\n¡Claro!` },
      [entra('precio?')],
    );
    expect(r.summary).toBe('Pregunta precios.');
    expect(r.inbox.sendAsAi.mock.calls[0][2]).toBe('¡Claro!');
  });
});

describe('La IA de prueba no lee el contexto como si lo dijera el cliente', () => {
  it('cita, resume y ubica solo con lo que escribió el cliente', async () => {
    const messages = toChatHistory([entra('Hola, ¿qué precio tiene?')] as never, CONTEXTO);
    const res = await new MockProvider().call({ model: 'mock', system: 's', messages, task: 'REPLY' } as never);
    expect(res.text).not.toMatch(/Contexto|Nombre conocido|Pasto/);
    const summary = await new MockProvider().call({ model: 'mock', system: 's', messages, task: 'SUMMARIZE' } as never);
    expect(summary.text).toContain('«Hola, ¿qué precio tiene?»');
    expect(summary.text).not.toMatch(/Contexto|Pasto/);
  });
});

describe('Lo que la IA le entrega al equipo tampoco trae el texto interno', () => {
  const sucio = `[Contexto del CRM]\n${CONTEXTO}\n[Fin del contexto]\n\n`;

  function setup(turno: Record<string, unknown> = {}) {
    const conv = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };
    const inbox = { findForSystem: vi.fn(async () => conv), recentMessages: vi.fn(async () => [entra('Hola')]), sendAsAi: vi.fn(), updateForSystem: vi.fn(), get: vi.fn() };
    const data = { reply: '', handoff: false, handoffReason: null, summary: 'R', score: 1, qualification: [], tags: [], ...turno };
    const gateway = { bloqueada: vi.fn(async () => false), config: vi.fn(async () => ({ autoReply: true })), run: vi.fn(async () => ({ data, model: 'mock', text: `${sucio}Claro que sí`, isFallback: false })) };
    const suggestions = { create: vi.fn(async () => ({ id: 's1' })), pending: vi.fn(async () => ({ id: 's0', text: 'x', source: 'BUTTON' })) };
    const routing = { handoff: vi.fn() };
    const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) }, aiSuggestion: { update: vi.fn() } };
    const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, { findById: vi.fn(async () => null), updateFromAi: vi.fn() } as never, { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() } as never, {} as never, routing as never, { publish: vi.fn() } as never, {} as never, suggestions as never, { activeForPrompt: async () => [] } as never, { record: vi.fn() } as never);
    const as = <T,>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
    return { agent, as, suggestions, routing };
  }

  it('al sugerir y al corregir', async () => {
    const { agent, as, suggestions } = setup();
    expect((await as(() => agent.suggest('c1'))).text).toBe('Claro que sí');
    expect((await as(() => agent.correct('c1', 'más corto', false))).text).toBe('Claro que sí');
    expect(suggestions.create.mock.calls.map((c) => (c as unknown[])[2])).toMatchObject([{ text: 'Claro que sí' }, { text: 'Claro que sí' }]);
  });

  it('sin motivo, queda el motivo de siempre', async () => {
    const { agent, routing } = setup({ handoff: true, handoffReason: null });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(routing.handoff.mock.calls[0]![2]).toMatchObject({ reason: 'Listo para atención personalizada' });
  });

  it('en el motivo del paso a asesor', async () => {
    const { agent, routing } = setup({ handoff: true, handoffReason: `${sucio}Pide un asesor` });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(routing.handoff.mock.calls[0]![2]).toMatchObject({ reason: 'Pide un asesor' });
  });
});
