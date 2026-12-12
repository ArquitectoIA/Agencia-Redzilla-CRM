import { OPENROUTER_FREE_FALLBACK, OpenRouterModelsService } from './openrouter-models.service.js';

const respuesta = (data: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => data }) as Response;

describe('OpenRouterModelsService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('devuelve solo los gratuitos, con Nemotron primero y el resto por tamaño de contexto', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta({ data: [
      { id: 'google/gemma-4-31b-it:free', context_length: 262144 },
      { id: 'pago/modelo', context_length: 999999 },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', context_length: 1000000 },
      { id: 'meta/muse-ember-1.1:free', context_length: 1048576 },
    ] })));
    expect(await new OpenRouterModelsService().freeModels()).toEqual(['nvidia/nemotron-3-ultra-550b-a55b:free', 'meta/muse-ember-1.1:free', 'google/gemma-4-31b-it:free']);
  });

  it('recuerda la lista: una segunda consulta no vuelve a llamar a OpenRouter', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respuesta({ data: [{ id: 'a/b:free', context_length: 1 }] }));
    vi.stubGlobal('fetch', fetchMock);
    const svc = new OpenRouterModelsService();
    await svc.freeModels();
    await svc.freeModels();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('dos consultas a la vez con la caché vacía hacen una sola llamada a OpenRouter', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respuesta({ data: [{ id: 'a/b:free', context_length: 1 }] }));
    vi.stubGlobal('fetch', fetchMock);
    const svc = new OpenRouterModelsService();
    await Promise.all([svc.freeModels(), svc.freeModels()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('pasada la hora de caché vuelve a consultar (la consulta compartida no queda pegada)', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockResolvedValue(respuesta({ data: [{ id: 'a/b:free', context_length: 1 }] }));
      vi.stubGlobal('fetch', fetchMock);
      const svc = new OpenRouterModelsService();
      await svc.freeModels();
      vi.advanceTimersByTime(61 * 60 * 1000);
      await svc.freeModels();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('si OpenRouter falla, responde la lista de respaldo (que incluye Nemotron) y no lanza', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')));
    const lista = await new OpenRouterModelsService().freeModels();
    expect(lista).toEqual(OPENROUTER_FREE_FALLBACK);
    expect(lista.some((m) => m.includes('nemotron'))).toBe(true);
  });

  it('si responde con error HTTP o sin gratuitos, también usa el respaldo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta({}, false)));
    expect(await new OpenRouterModelsService().freeModels()).toEqual(OPENROUTER_FREE_FALLBACK);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta({ data: [{ id: 'pago/x' }] })));
    expect(await new OpenRouterModelsService().freeModels()).toEqual(OPENROUTER_FREE_FALLBACK);
  });
});
