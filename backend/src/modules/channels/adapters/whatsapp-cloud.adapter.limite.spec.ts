import { Logger } from '@nestjs/common';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Límite de mensajes del negocio que informa Meta (R45): una lectura que NUNCA lanza y nunca deja el token ni la respuesta en los registros. */
const crypto = { decrypt: (s: string) => s.slice(4) };
const channel = (creds: object | null = { accessToken: 'TOKEN-SECRETO', wabaId: '2333' }, externalId = '1234567890') =>
  ({ id: 'ch1', accountId: 'acc', type: 'WHATSAPP', name: 'Ventas', externalId, settings: {}, credentials: creds ? `enc:${JSON.stringify(creds)}` : null }) as never;
const reply = (status: number, data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status }));

beforeAll(() => {
  vi.stubEnv('DATABASE_URL', 'postgresql://x:x@localhost:5433/x');
  vi.stubEnv('JWT_ACCESS_SECRET', 'a'.repeat(32));
  vi.stubEnv('JWT_REFRESH_SECRET', 'b'.repeat(32));
  vi.stubEnv('ENCRYPTION_KEY', Buffer.alloc(32, 1).toString('base64'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => vi.unstubAllEnvs());

const adapter = new WhatsAppCloudAdapter(crypto as never);

describe('límite de mensajes de Meta (messagingLimit)', () => {
  it('lee el campo del número conectado con el token en la cabecera y devuelve el valor tal cual', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { whatsapp_business_manager_messaging_limit: 'TIER_250', id: '1234567890' }));
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.messagingLimit(channel())).resolves.toBe('TIER_250');
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    const u = new URL(url);
    expect(u.host).toBe('graph.facebook.com');
    expect(u.pathname).toMatch(/\/1234567890$/);
    expect(u.searchParams.get('fields')).toBe('whatsapp_business_manager_messaging_limit');
    expect(url).not.toContain('TOKEN-SECRETO');
    expect(init.headers.authorization).toBe('Bearer TOKEN-SECRETO');
    expect(init.signal).toBeInstanceOf(AbortSignal); // con tiempo de espera
  });

  it.each([
    ['Meta responde 500', () => reply(500, { error: { message: 'boom TOKEN-SECRETO', code: 1 } })],
    ['token vencido (190)', () => reply(400, { error: { message: 'Invalid OAuth', code: 190 } })],
    ['sin el campo', () => reply(200, { id: '1234567890' })],
    ['el campo no es texto', () => reply(200, { whatsapp_business_manager_messaging_limit: 250 })],
    ['cuerpo que no es JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['sin red o tiempo agotado', () => Promise.reject(new DOMException('timeout TOKEN-SECRETO', 'TimeoutError'))],
  ])('%s → undefined, sin lanzar', async (_name, response) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response));
    await expect(adapter.messagingLimit(channel())).resolves.toBeUndefined();
  });

  it.each([['..'], ['../1234'], ['123/456'], ['PN1'], ['']])('el id del número %j no es numérico → undefined y NO se llama a Graph', async (externalId) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.messagingLimit(channel(undefined, externalId))).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sin credenciales no llama a Meta y devuelve undefined', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(adapter.messagingLimit(channel(null))).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('no deja ni el token ni la respuesta de Meta en los registros, con éxito o con fallo', async () => {
    const logs: string[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')); });
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => reply(200, { whatsapp_business_manager_messaging_limit: 'TIER_SECRETO_RARO' })).mockImplementationOnce(() => reply(500, { error: { message: 'detalle privado TOKEN-SECRETO' } })));
    await adapter.messagingLimit(channel());
    await adapter.messagingLimit(channel());
    const todo = logs.join('\n');
    expect(todo).not.toContain('TOKEN-SECRETO');
    expect(todo).not.toContain('TIER_SECRETO_RARO');
    expect(todo).not.toContain('detalle privado');
  });
});
