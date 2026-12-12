import { AiProvidersService } from './ai-providers.service.js';

vi.mock('../../common/context/tenant-context.js', () => ({ TenantContext: { current: () => ({ accountId: 'acc-1', role: 'OWNER' }) } }));

type Row = { id: string; accountId: string; position: number; provider: string; model: string; apiKey: string | null };

function setup(rows: Row[], defaults: { provider: string; model: string; key: null; isFallback: boolean }[] = []) {
  const prisma = {
    aiProviderStep: {
      findMany: vi.fn().mockImplementation(async ({ where }: { where: { accountId: string } }) => rows.filter((r) => r.accountId === where.accountId)),
      findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: string; accountId: string } }) => rows.find((r) => r.id === where.id && r.accountId === where.accountId) ?? null),
      deleteMany: vi.fn().mockReturnValue('borrar'),
      createMany: vi.fn().mockReturnValue('crear'),
    },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const crypto = { encrypt: (s: string) => `enc(${s})`, decrypt: (s: string) => s.replace(/^enc\((.*)\)$/, '$1'), mask: (s: string | null) => (s ? `••••${s.slice(-4)}` : null) };
  const gateway = { resolveChain: vi.fn().mockResolvedValue(defaults), probe: vi.fn().mockResolvedValue({ ok: true, ms: 5 }) };
  return { service: new AiProvidersService(prisma as never, crypto as never, gateway as never), prisma, gateway };
}

describe('AiProvidersService', () => {
  it('cada paso trae si es gratuito y si el proveedor puede usar los datos; con llave propia ya no', async () => {
    const { service } = setup([
      { id: 'a', accountId: 'acc-1', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: null },
      { id: 'b', accountId: 'acc-1', position: 1, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: null },
      { id: 'c', accountId: 'acc-1', position: 2, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: 'enc(AIza-1234567890)' },
    ]);
    const v = await service.view();
    expect(v.chain.map((c) => [c.free, c.mayUseData, c.hasOwnKey])).toEqual([
      [true, false, false],
      [true, true, false],
      [false, false, true],
    ]);
    expect(v.chain[2].keyMask).toBe('••••7890');
    expect(JSON.stringify(v)).not.toContain('AIza-1234567890');
  });

  it('sin pasos guardados muestra la cadena por defecto como tal', async () => {
    const { service } = setup([], [{ provider: 'groq', model: 'llama-3.3-70b-versatile', key: null, isFallback: false }]);
    expect(await service.view()).toMatchObject({ isDefault: true, usingTestAi: false });
  });

  it('probar con un stepId busca el paso solo en la cuenta de quien pide', async () => {
    const { service, prisma, gateway } = setup([{ id: 'ajeno', accountId: 'otra', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: 'enc(llave-ajena-12345678)' }]);
    await service.test({ provider: 'groq', model: 'llama-3.3-70b-versatile', stepId: 'ajeno' });
    expect(prisma.aiProviderStep.findFirst).toHaveBeenCalledWith({ where: { id: 'ajeno', accountId: 'acc-1' } });
    expect(gateway.probe).toHaveBeenCalledWith('groq', 'llama-3.3-70b-versatile', undefined, 'acc-1');
  });

  it('probar con la llave guardada de un paso de otro proveedor no la usa', async () => {
    const { service, gateway } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'openai', model: 'gpt-x', apiKey: 'enc(llave-openai-12345678)' }]);
    await service.test({ provider: 'groq', model: 'llama-3.3-70b-versatile', stepId: 'a' });
    expect(gateway.probe).toHaveBeenCalledWith('groq', 'llama-3.3-70b-versatile', undefined, 'acc-1');
  });

  it('probar con una llave pegada la usa tal cual', async () => {
    const { service, gateway } = setup([]);
    await service.test({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'sk-mia-12345678' });
    expect(gateway.probe).toHaveBeenCalledWith('anthropic', 'claude-opus-5-5', 'sk-mia-12345678', 'acc-1');
  });

  it('sin llave, un modelo de pago no se prueba con la llave de la plataforma', async () => {
    const { service, gateway } = setup([]);
    await expect(service.test({ provider: 'anthropic', model: 'claude-opus-5-5' })).rejects.toThrow(/gratuito|llave/i);
    expect(gateway.probe).not.toHaveBeenCalled();
  });

  it('al guardar, un paso con id conserva su llave solo si sigue siendo del mismo proveedor', async () => {
    const { service, prisma } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: 'enc(AIza-1234567890)' }]);
    await service.replace([{ id: 'a', provider: 'gemini', model: 'gemini-2.0-flash' }]);
    expect(prisma.aiProviderStep.createMany.mock.calls[0][0].data[0].apiKey).toBe('enc(AIza-1234567890)');
    await service.replace([{ id: 'a', provider: 'groq', model: 'llama-3.3-70b-versatile' }]);
    expect(prisma.aiProviderStep.createMany.mock.calls[1][0].data[0].apiKey).toBeNull();
  });

  it('el «:free» solo vale en OpenRouter: en otro proveedor un modelo no listado sigue siendo rechazado', async () => {
    const { service } = setup([]);
    await expect(service.replace([{ provider: 'groq', model: 'x:free' }])).rejects.toThrow(/no es gratuito/);
    await expect(service.replace([{ provider: 'openrouter', model: 'x/y:free' }])).resolves.toBeDefined();
  });

  it('un paso ya guardado (p. ej. migrado) que no cambia se conserva aunque no sea gratuito; si se cambia el modelo, se exige la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'anthropic', model: 'claude-opus-5-5', apiKey: null }]);
    await expect(service.replace([{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5' }])).resolves.toBeDefined();
    await expect(service.replace([{ id: 'a', provider: 'anthropic', model: 'claude-sonnet-5-5' }])).rejects.toThrow(/gratuito|llave/i);
  });

  it('cambiar solo el proveedor de un paso guardado (mismo modelo) vuelve a exigir la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'groq', model: 'gpt-x', apiKey: null }]);
    await expect(service.replace([{ id: 'a', provider: 'openai', model: 'gpt-x' }])).rejects.toThrow(/gratuito|llave/i);
  });

  it('quitar la llave a un paso de pago sin tocar proveedor ni modelo no se salta la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'enc(sk-ant-12345678)' }]);
    await expect(service.replace([{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5', apiKey: null }])).rejects.toThrow(/gratuito|llave/i);
    await expect(service.replace([{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5' }])).resolves.toBeDefined();
  });
});