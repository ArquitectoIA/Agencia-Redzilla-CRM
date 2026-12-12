import { GeminiProvider, GroqProvider, OpenAiProvider, OpenRouterProvider } from './openai-compatible.provider.js';

const llaves = vi.hoisted(() => ({ GROQ_API_KEY: '', GEMINI_API_KEY: '', OPENROUTER_API_KEY: '', OPENAI_API_KEY: '' }));
vi.mock('../../../config/env.js', () => ({ env: () => llaves }));

describe('Llaves de la plataforma de los proveedores gratuitos', () => {
  beforeEach(() => Object.assign(llaves, { GROQ_API_KEY: '', GEMINI_API_KEY: '', OPENROUTER_API_KEY: '', OPENAI_API_KEY: '' }));

  it('sin llave en el servidor, ningún proveedor dice tener llave de la plataforma', () => {
    for (const p of [new GroqProvider(), new GeminiProvider(), new OpenRouterProvider(), new OpenAiProvider()]) expect(p.hasPlatformKey()).toBe(false);
  });

  it('cada proveedor mira su propia variable', () => {
    llaves.GROQ_API_KEY = 'g';
    expect(new GroqProvider().hasPlatformKey()).toBe(true);
    expect(new GeminiProvider().hasPlatformKey()).toBe(false);
    llaves.GEMINI_API_KEY = 'x';
    llaves.OPENROUTER_API_KEY = 'y';
    expect(new GeminiProvider().hasPlatformKey()).toBe(true);
    expect(new OpenRouterProvider().hasPlatformKey()).toBe(true);
  });

  it('Groq se llama con su dirección compatible con OpenAI', () => {
    expect(new GroqProvider().name).toBe('groq');
    expect((new GroqProvider() as unknown as { baseURL: string }).baseURL).toBe('https://api.groq.com/openai/v1');
  });
});
