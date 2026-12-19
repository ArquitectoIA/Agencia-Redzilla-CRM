import { describe, expect, it, vi } from 'vitest';
import { AgentService } from './agent.service.js';

/** G2 · Lo que etiqueta la IA queda en la auditoría de la cuenta como hecho por la IA. */
describe('AgentService.applyInsights: origen de las etiquetas', () => {
  it('pasa «IA» como origen al etiquetar, para que la auditoría la muestre como la IA', async () => {
    const tags = { tagPersonByNames: vi.fn(async () => []) };
    const agent = Object.create(AgentService.prototype) as AgentService;
    Object.assign(agent, {
      identity: { findById: vi.fn(async () => null), updateFromAi: vi.fn() },
      inbox: { updateForSystem: vi.fn() },
      tags,
      gateway: { config: vi.fn(async () => ({})) },
      pipeline: { moveToQualified: vi.fn() },
      events: { publish: vi.fn() },
    });
    const turno = { summary: 's', score: 10, qualification: [], tags: ['VIP'], handoff: false };
    await (agent as unknown as { applyInsights(a: string, p: string, c: string, t: unknown, s: string[]): Promise<void> }).applyInsights('a1', 'p1', 'c1', turno, []);
    expect(tags.tagPersonByNames).toHaveBeenCalledWith('a1', 'p1', ['VIP'], 0.8, { kind: 'AI' });
  });
});
