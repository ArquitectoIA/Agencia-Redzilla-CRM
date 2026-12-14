import { AiProvidersService } from './ai-providers.service.js';

vi.mock('../../common/context/tenant-context.js', () => ({ TenantContext: { current: () => ({ accountId: 'acc-1', role: 'OWNER' }) } }));

type Row = { id: string; accountId: string; position: number; provider: string; model: string; apiKey: string | null; role?: 'ATENCION' | 'INTERNO' };

function setup(rows: Row[], defaults: { provider: string; model: string; key: null; isFallback: boolean }[] = []) {
  const prisma = {
    aiProviderStep: {
      // Como la base: filtra por cuenta, por rol (sin rol = atención al cliente) y por ids si se piden.
      findMany: vi.fn().mockImplementation(async ({ where }: { where: { accountId: string; role?: string; id?: { in: string[] } } }) =>
        rows.filter((r) => r.accountId === where.accountId && (!where.role || (r.role ?? 'ATENCION') === where.role) && (!where.id || where.id.in.includes(r.id))),
      ),
      findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: string; accountId: string } }) => rows.find((r) => r.id === where.id && r.accountId === where.accountId) ?? null),
      deleteMany: vi.fn().mockReturnValue('borrar'),
      createMany: vi.fn().mockReturnValue('crear'),
    },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const crypto = { encrypt: (s: string) => `enc(${s})`, decrypt: (s: string) => s.replace(/^enc\((.*)\)$/, '$1'), mask: (s: string | null) => (s ? `••••${s.slice(-4)}` : null) };
  const gateway = { isInternalAccount: vi.fn().mockResolvedValue(false), resolveChain: vi.fn().mockResolvedValue(defaults), probe: vi.fn().mockResolvedValue({ ok: true, ms: 5 }) };
  const openrouter = { freeModels: vi.fn().mockResolvedValue(['nvidia/nemotron-3-ultra-550b-a55b:free', 'x/vivo:free']) };
  return { service: new AiProvidersService(prisma as never, crypto as never, gateway as never, openrouter as never), prisma, gateway, openrouter };
}

describe('AiProvidersService', () => {
  it('cada paso trae si es gratuito y si el proveedor puede usar los datos; con llave propia deja de ser «gratuito de la plataforma» pero el aviso de datos se mantiene', async () => {
    const { service } = setup([
      { id: 'a', accountId: 'acc-1', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: null },
      { id: 'b', accountId: 'acc-1', position: 1, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: null },
      { id: 'c', accountId: 'acc-1', position: 2, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: 'enc(AIza-1234567890)' },
    ]);
    const v = await service.view();
    // Una llave propia de un proveedor con plan gratuito también avisa: no sabemos si la llave es gratuita, la persona sí.
    expect(v.chain.map((c) => [c.free, c.mayUseData, c.hasOwnKey])).toEqual([
      [true, false, false],
      [true, true, false],
      [false, true, true],
    ]);
    expect(v.chain[2].keyMask).toBe('••••7890');
    expect(JSON.stringify(v)).not.toContain('AIza-1234567890');
  });

  it('sin pasos guardados muestra la cadena por defecto como tal', async () => {
    const { service } = setup([], [{ provider: 'groq', model: 'llama-3.3-70b-versatile', key: null, isFallback: false }]);
    expect(await service.view()).toMatchObject({ isDefault: true, usingTestAi: false });
  });

  it('sin IA disponible (cadena vacía) la vista lo dice y no habla de IA de prueba', async () => {
    const { service } = setup([], []);
    expect(await service.view()).toMatchObject({ noAiAvailable: true, usingTestAi: false });
  });

  it('una cuenta de cliente no puede guardar la IA de prueba como proveedor', async () => {
    const { service, prisma } = setup([]);
    await expect(service.replace('ATENCION', [{ provider: 'mock', model: 'mock-small', apiKey: 'una-llave-cualquiera' }] as never)).rejects.toThrow('equipo interno');
    expect(prisma.$transaction).not.toHaveBeenCalled();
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
    await service.replace('ATENCION', [{ id: 'a', provider: 'gemini', model: 'gemini-2.0-flash' }]);
    expect(prisma.aiProviderStep.createMany.mock.calls[0][0].data[0].apiKey).toBe('enc(AIza-1234567890)');
    await service.replace('ATENCION', [{ id: 'a', provider: 'groq', model: 'llama-3.3-70b-versatile' }]);
    expect(prisma.aiProviderStep.createMany.mock.calls[1][0].data[0].apiKey).toBeNull();
  });

  it('el «:free» solo vale en OpenRouter: en otro proveedor un modelo no listado sigue siendo rechazado', async () => {
    const { service } = setup([]);
    await expect(service.replace('ATENCION', [{ provider: 'groq', model: 'x:free' }])).rejects.toThrow(/no es gratuito/);
    await expect(service.replace('ATENCION', [{ provider: 'openrouter', model: 'x/y:free' }])).resolves.toBeDefined();
  });

  it('un paso ya guardado (p. ej. migrado) que no cambia se conserva aunque no sea gratuito; si se cambia el modelo, se exige la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'anthropic', model: 'claude-opus-5-5', apiKey: null }]);
    await expect(service.replace('ATENCION', [{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5' }])).resolves.toBeDefined();
    await expect(service.replace('ATENCION', [{ id: 'a', provider: 'anthropic', model: 'claude-sonnet-5-5' }])).rejects.toThrow(/gratuito|llave/i);
  });

  it('cambiar solo el proveedor de un paso guardado (mismo modelo) vuelve a exigir la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'groq', model: 'gpt-x', apiKey: null }]);
    await expect(service.replace('ATENCION', [{ id: 'a', provider: 'openai', model: 'gpt-x' }])).rejects.toThrow(/gratuito|llave/i);
  });

  it('quitar la llave a un paso de pago sin tocar proveedor ni modelo no se salta la regla', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'enc(sk-ant-12345678)' }]);
    await expect(service.replace('ATENCION', [{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5', apiKey: null }])).rejects.toThrow(/gratuito|llave/i);
    await expect(service.replace('ATENCION', [{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5' }])).resolves.toBeDefined();
  });

  it('el trabajo interno sin pasos propios dice que usa la cadena de atención al cliente', async () => {
    const { service, gateway } = setup([], [{ provider: 'groq', model: 'llama-3.3-70b-versatile', key: null, isFallback: false }]);
    const v = await service.view('INTERNO');
    expect(v).toMatchObject({ role: 'INTERNO', usesAttentionChain: true, chain: [] });
    expect(gateway.resolveChain).toHaveBeenCalledWith('acc-1', 'INTERNO');
  });

  it('la atención al cliente no puede quedarse sin proveedores, pero el trabajo interno sí (usa la de atención)', async () => {
    const { service, prisma } = setup([]);
    await expect(service.replace('ATENCION', [])).rejects.toThrow(/al menos un proveedor/);
    await expect(service.replace('INTERNO', [])).resolves.toBeDefined();
    expect(prisma.aiProviderStep.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', role: 'INTERNO' } });
  });

  it('guardar un rol solo borra y crea los pasos de ese rol', async () => {
    const { service, prisma } = setup([]);
    await service.replace('INTERNO', [{ provider: 'groq', model: 'llama-3.3-70b-versatile' }]);
    expect(prisma.aiProviderStep.deleteMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', role: 'INTERNO' } });
    expect(prisma.aiProviderStep.createMany.mock.calls[0][0].data[0]).toMatchObject({ role: 'INTERNO', accountId: 'acc-1', position: 0 });
  });

  it('el catálogo de OpenRouter trae la lista viva (con Nemotron); los demás proveedores conservan la suya', async () => {
    const { service } = setup([]);
    const v = await service.view();
    expect(v.catalog.find((c) => c.provider === 'openrouter')!.models).toEqual(['nvidia/nemotron-3-ultra-550b-a55b:free', 'x/vivo:free']);
    expect(v.catalog.find((c) => c.provider === 'groq')!.models).toContain('llama-3.3-70b-versatile');
  });

  it('un modelo gratuito de OpenRouter que no está en la lista (pero termina en «:free») se acepta sin llave propia', async () => {
    const { service } = setup([]);
    await expect(service.replace('ATENCION', [{ provider: 'openrouter', model: 'nuevo/de-hoy:free' }])).resolves.toBeDefined();
  });

  it('un paso de OTRO rol no cede su llave ni su identidad: guardarlo en este rol lo trata como nuevo y exige la regla gratuita', async () => {
    const { service } = setup([{ id: 'a', accountId: 'acc-1', position: 0, role: 'ATENCION', provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'enc(sk-ant-12345678)' }]);
    await expect(service.replace('INTERNO', [{ id: 'a', provider: 'anthropic', model: 'claude-opus-5-5' }])).rejects.toThrow(/gratuito|llave/i);
  });

  it('el trabajo interno sin cadena propia también trae la lista viva de modelos de OpenRouter', async () => {
    const { service } = setup([]);
    const v = await service.view('INTERNO');
    expect(v.catalog.find((c) => c.provider === 'openrouter')!.models).toEqual(['nvidia/nemotron-3-ultra-550b-a55b:free', 'x/vivo:free']);
  });

  it('una llave propia de Groq, que no usa los datos, no avisa; la de pago de OpenAI tampoco', async () => {
    const { service } = setup([
      { id: 'a', accountId: 'acc-1', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: 'enc(gsk_1234567890)' },
      { id: 'b', accountId: 'acc-1', position: 1, provider: 'openai', model: 'gpt-x', apiKey: 'enc(sk-1234567890)' },
    ]);
    const v = await service.view();
    expect(v.chain.map((c) => c.mayUseData)).toEqual([false, false]);
  });

  it('la cadena tiene como máximo tres pasos: con cuatro no guarda nada', async () => {
    const { service, prisma } = setup([]);
    const paso = (provider: string, model: string) => ({ provider, model });
    const cuatro = [paso('groq', 'llama-3.3-70b-versatile'), paso('gemini', 'gemini-2.0-flash'), paso('openrouter', 'a/b:free'), paso('openrouter', 'c/d:free')];
    await expect(service.replace('ATENCION', cuatro)).rejects.toThrow(/hasta 3/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await expect(service.replace('ATENCION', cuatro.slice(0, 3))).resolves.toBeDefined();
  });

  it('el límite de tres pasos también vale para el trabajo interno', async () => {
    const { service } = setup([]);
    const p = { provider: 'groq', model: 'llama-3.3-70b-versatile' };
    await expect(service.replace('INTERNO', [p, p, p, p])).rejects.toThrow(/hasta 3/);
  });
});
