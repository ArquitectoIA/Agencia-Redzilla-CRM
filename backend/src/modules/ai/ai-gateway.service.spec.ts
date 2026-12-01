import { AiBudgetExceededError, AiGatewayService, AiUnavailableError } from './ai-gateway.service.js';
import { AiProviderError, type AiProvider } from './providers/ai-provider.js';

function setup(opts: { primaryFails?: boolean; budget?: number | null; spent?: number }) {
  const usage: { model: string; isFallback: boolean; success: boolean }[] = [];
  const prisma = {
    aiAgentConfig: {
      upsert: vi.fn().mockResolvedValue({
        accountId: 'acc',
        primaryProvider: 'p1',
        primaryModel: 'm1',
        primaryApiKey: null,
        fallbackProvider: 'p2',
        fallbackModel: 'm2',
        fallbackApiKey: null,
        monthlyBudgetUsd: opts.budget ?? null,
      }),
    },
    aiUsage: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { costUsd: opts.spent ?? 0 } }),
      create: vi.fn().mockImplementation(({ data }) => (usage.push(data), Promise.resolve(data))),
    },
    aiModelPrice: { findFirst: vi.fn().mockResolvedValue({ inputPerMTok: 1, outputPerMTok: 1, cachedPerMTok: 0 }) },
  };
  const ok = (name: string): AiProvider => ({
    name,
    call: vi.fn().mockResolvedValue({ text: `hola desde ${name}`, inputTokens: 100, outputTokens: 10, cachedTokens: 0 }),
  });
  const p1: AiProvider = opts.primaryFails ? { name: 'p1', call: vi.fn().mockRejectedValue(new AiProviderError('caído', 'p1')) } : ok('p1');
  const p2 = ok('p2');
  const crypto = { decrypt: (s: string) => s };
  const gateway = new AiGatewayService(prisma as never, crypto as never, [p1, p2]);
  return { gateway, usage, p1, p2 };
}

const req = { system: 's', messages: [{ role: 'user' as const, content: 'hola' }], maxTokens: 100 };

describe('AiGatewayService (principal + respaldo)', () => {
  it('usa el modelo principal y registra el consumo', async () => {
    const { gateway, usage, p2 } = setup({});
    const r = await gateway.run({ accountId: 'acc', conversationId: 'c1', task: 'REPLY' }, req);
    expect(r).toMatchObject({ provider: 'p1', model: 'm1', isFallback: false });
    expect(p2.call).not.toHaveBeenCalled();
    expect(usage).toEqual([expect.objectContaining({ model: 'm1', isFallback: false, success: true, conversationId: 'c1', task: 'REPLY' })]);
  });

  it('si el principal falla entra el respaldo, sin que la persona lo note', async () => {
    const { gateway, usage } = setup({ primaryFails: true });
    const r = await gateway.run({ accountId: 'acc', task: 'REPLY' }, req);
    expect(r).toMatchObject({ provider: 'p2', isFallback: true, text: 'hola desde p2' });
    expect(usage.map((u) => [u.model, u.success])).toEqual([
      ['m1', false],
      ['m2', true],
    ]);
  });

  it('tras fallar, el principal queda en pausa unos minutos (interruptor)', async () => {
    const { gateway, p1 } = setup({ primaryFails: true });
    await gateway.run({ accountId: 'acc', task: 'REPLY' }, req);
    await gateway.run({ accountId: 'acc', task: 'REPLY' }, req);
    expect(p1.call).toHaveBeenCalledTimes(1);
  });

  it('respeta el tope mensual de gasto', async () => {
    const { gateway } = setup({ budget: 10, spent: 10 });
    await expect(gateway.run({ accountId: 'acc', task: 'REPLY' }, req)).rejects.toBeInstanceOf(AiBudgetExceededError);
  });

  it('si ningún modelo responde, avisa para pasar a un humano', async () => {
    const { gateway, p2 } = setup({ primaryFails: true });
    (p2.call as ReturnType<typeof vi.fn>).mockRejectedValue(new AiProviderError('también caído', 'p2'));
    await expect(gateway.run({ accountId: 'acc', task: 'REPLY' }, req)).rejects.toBeInstanceOf(AiUnavailableError);
  });
});
