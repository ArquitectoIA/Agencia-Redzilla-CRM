import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';
import { agentTurnSchema } from './agent.prompts.js';

/** D4: cuando la IA dice «no supe», la pregunta del cliente se guarda; solo al responderle al cliente y solo por «no supe». */
const TURNO = { reply: 'Déjame confirmarlo', handoff: false, handoffReason: null, summary: 'Resumen', score: 10, qualification: [], tags: [] };
const DE_LA_IA = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };
const DE_UNA_PERSONA = { ...DE_LA_IA, status: 'OPEN', aiState: 'PAUSED' };

function setup(f: { turn?: Record<string, unknown>; conversation?: Record<string, unknown>; recordError?: Error } = {}) {
  const conversation = f.conversation ?? DE_LA_IA;
  const inbox = {
    findForSystem: vi.fn(async () => conversation),
    recentMessages: vi.fn(async () => [
      { type: 'TEXT', direction: 'INBOUND', body: 'Hola' },
      { type: 'TEXT', direction: 'OUTBOUND', body: '¿En qué te ayudo?' },
      { type: 'TEXT', direction: 'INBOUND', body: '¿Tienen garantía de 2 años?' },
    ]),
    sendAsAi: vi.fn(async () => ({ id: 'm1' })),
    updateForSystem: vi.fn(),
  };
  const gateway = {
    bloqueada: vi.fn(async () => false),
    config: vi.fn(async () => ({ enabled: true, autoReply: true, trainingMode: false, replyDelaySeconds: 8, qualificationCriteria: [] })),
    run: vi.fn(async () => ({ data: { ...TURNO, ...f.turn }, model: 'mock-small', text: 'x', isFallback: false })),
  };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
  const record = vi.fn(async () => {
    if (f.recordError) throw f.recordError;
    return true;
  });
  const routing = { handoff: vi.fn() };
  const agent = new AgentService(
    prisma as never,
    {} as never,
    gateway as never,
    inbox as never,
    { findById: vi.fn(async () => null), updateFromAi: vi.fn() } as never,
    { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() } as never,
    {} as never,
    routing as never,
    { publish: vi.fn() } as never,
    { getJob: vi.fn(), add: vi.fn() } as never,
    { create: vi.fn() } as never,
    { activeForPrompt: async () => [] } as never,
    { record } as never,
  );
  return { agent, record, routing, inbox };
}

describe('La IA no supo responder → se guarda la pregunta', () => {
  it('al responderle al cliente con «no supe», guarda lo último que preguntó el cliente', async () => {
    const { agent, record } = setup({ turn: { notSure: true } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(record).toHaveBeenCalledWith('acc-1', 'c1', '¿Tienen garantía de 2 años?');
  });

  it('un pase a asesor por compra o queja NO guarda nada (handoff no es «no supe»)', async () => {
    const { agent, record, routing } = setup({ turn: { handoff: true, handoffReason: 'Listo para comprar' } });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(routing.handoff).toHaveBeenCalledOnce();
    expect(record).not.toHaveBeenCalled();
  });

  it('en modo «analyze» (chat que atiende una persona) no se guarda, aunque diga «no supe»', async () => {
    const { agent, record } = setup({ turn: { notSure: true }, conversation: DE_UNA_PERSONA });
    await agent.runTurn('acc-1', 'c1', 'analyze');
    expect(record).not.toHaveBeenCalled();
  });

  it('si guardar falla, el turno sigue: la respuesta ya salió y el pase a asesor también', async () => {
    const { agent, inbox, routing } = setup({ turn: { notSure: true, handoff: true }, recordError: new Error('base caída') });
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).toHaveBeenCalledOnce();
    expect(routing.handoff).toHaveBeenCalledOnce();
  });
});

describe('Campo «notSure» de la salida de la IA', () => {
  const base = { reply: 'Hola', handoff: false, handoffReason: null, tags: [], qualification: [], score: 5, summary: 's', nextAction: null };
  it('es opcional: un modelo gratis que no lo manda no falla la validación', () => {
    expect(agentTurnSchema.safeParse(base).success).toBe(true);
  });
  it('acepta true y false', () => {
    expect(agentTurnSchema.parse({ ...base, notSure: true }).notSure).toBe(true);
    expect(agentTurnSchema.parse({ ...base, notSure: false }).notSure).toBe(false);
  });
});
