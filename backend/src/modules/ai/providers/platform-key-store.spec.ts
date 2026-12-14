import { AnthropicProvider } from './anthropic.provider.js';
import { GroqProvider } from './openai-compatible.provider.js';
import { platformKeyStore } from './platform-key-store.js';

const llaves = vi.hoisted(() => ({ GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' }));
vi.mock('../../../config/env.js', () => ({ env: () => llaves }));

describe('Llaves de la plataforma puestas desde el panel (D6)', () => {
  beforeEach(() => {
    Object.assign(llaves, { GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' });
    platformKeyStore.replaceAll([]);
  });

  it('con llave en el panel y ninguna en el servidor, el proveedor dice tener llave sin esperar', () => {
    expect(new GroqProvider().hasPlatformKey()).toBe(false);
    platformKeyStore.set('groq', 'PRIMARY', 'gsk-panel-1234');
    expect(new GroqProvider().hasPlatformKey()).toBe(true);
    expect(new AnthropicProvider().hasPlatformKey()).toBe(false);
  });

  it('quitar la llave del panel devuelve al proveedor a la del servidor', () => {
    llaves.GROQ_API_KEY = 'del-servidor';
    platformKeyStore.set('groq', 'PRIMARY', 'del-panel');
    platformKeyStore.remove('groq', 'PRIMARY');
    expect(platformKeyStore.first('groq')).toBeUndefined();
    expect(new GroqProvider().hasPlatformKey()).toBe(true);
    expect((new GroqProvider() as unknown as { platformKey(): string }).platformKey()).toBe('del-servidor');
  });

  it('la principal va antes que el respaldo y el panel antes que el servidor', () => {
    llaves.ANTHROPIC_API_KEY = 'srv';
    platformKeyStore.set('anthropic', 'BACKUP', 'resp');
    expect(platformKeyStore.first('anthropic')).toBe('resp');
    platformKeyStore.set('anthropic', 'PRIMARY', 'prin');
    expect(platformKeyStore.first('anthropic')).toBe('prin');
    expect(new AnthropicProvider().serverKey()).toBe('srv');
  });
});
