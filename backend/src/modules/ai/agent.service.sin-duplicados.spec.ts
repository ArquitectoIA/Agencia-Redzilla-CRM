import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';

/**
 * P2-1: la IA y una persona no contestan a la vez. La IA tarda en pensar; si mientras tanto un asesor respondió o tomó el
 * chat, lo que la IA iba a decir se descarta (antes se mandaba igual y el cliente recibía dos respuestas).
 */
const TURNO = { reply: 'Hola, ¿en qué te ayudo?', handoff: true, handoffReason: 'Quiere hablar con alguien', summary: 'Resumen', score: 10, qualification: [], tags: [] };
const DE_LA_IA = { id: 'c1', personId: 'p1', status: 'BOT', aiEnabled: true, aiState: 'ATTENDING', person: { name: 'Ana', qualification: [] }, referral: null };
const YA_DE_UN_ASESOR = { ...DE_LA_IA, status: 'OPEN', aiState: 'PAUSED' };

function setup(despuesDePensar: Record<string, unknown>) {
  const findForSystem = vi.fn().mockResolvedValueOnce(DE_LA_IA).mockResolvedValue(despuesDePensar);
  const inbox = {
    findForSystem,
    recentMessages: vi.fn(async () => [{ type: 'TEXT', direction: 'INBOUND', body: 'Hola' }]),
    sendAsAi: vi.fn(async () => ({ id: 'm1' })),
    updateForSystem: vi.fn(),
  };
  const routing = { handoff: vi.fn() };
  const gateway = { bloqueada: vi.fn(async () => false), config: vi.fn(async () => ({})), run: vi.fn(async () => ({ data: TURNO, model: 'mock' })) };
  const prisma = { account: { findUniqueOrThrow: vi.fn(async () => ({ name: 'Redzilla' })) } };
  const tags = { catalog: vi.fn(async () => []), tagPersonByNames: vi.fn() };
  const identity = { findById: vi.fn(async () => null), updateFromAi: vi.fn() };
  const agent = new AgentService(prisma as never, {} as never, gateway as never, inbox as never, identity as never, tags as never, {} as never, routing as never, { publish: vi.fn() } as never, {} as never, {} as never, { activeForPrompt: async () => [] } as never, { record: vi.fn() } as never);
  return { agent, inbox, routing };
}

describe('La IA no contesta encima de una persona', () => {
  it('si nadie intervino, responde y entrega el chat como antes', async () => {
    const { agent, inbox, routing } = setup(DE_LA_IA);
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).toHaveBeenCalledOnce();
    expect(routing.handoff).toHaveBeenCalledOnce();
  });

  it('si un asesor respondió mientras la IA pensaba, no manda su respuesta ni entrega el chat', async () => {
    const { agent, inbox, routing } = setup(YA_DE_UN_ASESOR);
    await agent.runTurn('acc-1', 'c1', 'reply');
    expect(inbox.sendAsAi).not.toHaveBeenCalled();
    expect(routing.handoff).not.toHaveBeenCalled();
  });
});
