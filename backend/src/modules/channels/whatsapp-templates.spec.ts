import { WhatsAppCloudAdapter } from './adapters/whatsapp-cloud.adapter.js';
import { ChannelsService } from './channels.service.js';

const crypto = { encrypt: (p: string) => `enc:${p}`, decrypt: (s: string) => s.slice(4) };
const sealed = (creds: object) => crypto.encrypt(JSON.stringify(creds));
const channel = (over: Record<string, unknown> = {}) =>
  ({ id: 'ch1', accountId: 'acc', type: 'WHATSAPP', name: 'Ventas', externalId: 'PN1', settings: { simulated: false }, credentials: sealed({ accessToken: 'TOKEN-SECRETO', wabaId: 'waba-1' }), ...over }) as never;
const reply = (status: number, data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status }));

beforeAll(() => {
  // Configuración mínima de prueba: ningún valor es real.
  vi.stubEnv('DATABASE_URL', 'postgresql://x:x@localhost:5433/x');
  vi.stubEnv('JWT_ACCESS_SECRET', 'a'.repeat(32));
  vi.stubEnv('JWT_REFRESH_SECRET', 'b'.repeat(32));
  vi.stubEnv('ENCRYPTION_KEY', Buffer.alloc(32, 1).toString('base64'));
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => vi.unstubAllEnvs());

describe('WhatsAppCloudAdapter: plantillas', () => {
  const adapter = new WhatsAppCloudAdapter(crypto as never);

  it('recorre todas las páginas sin seguir la URL que devuelve Meta', async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => reply(200, { data: [{ name: 'a', language: 'es', status: 'APPROVED', category: 'UTILITY', components: [] }], paging: { cursors: { after: 'C2' }, next: 'https://malo.example/x' } }))
      .mockImplementationOnce(() => reply(200, { data: [{ name: 'b', language: 'en_US', status: 'PAUSED', category: 'MARKETING', components: [], parameter_format: 'NAMED' }] }));
    vi.stubGlobal('fetch', fetch);
    const templates = await adapter.listTemplates(channel());
    expect(templates).toEqual([
      { name: 'a', language: 'es', status: 'APPROVED', category: 'UTILITY', components: [], parameterFormat: 'POSITIONAL' },
      { name: 'b', language: 'en_US', status: 'PAUSED', category: 'MARKETING', components: [], parameterFormat: 'NAMED' },
    ]);
    const [first, second] = fetch.mock.calls.map((c) => new URL(c[0] as string));
    expect(first!.pathname).toMatch(/\/waba-1\/message_templates$/);
    expect(second!.host).toBe('graph.facebook.com');
    expect(second!.searchParams.get('after')).toBe('C2');
    expect(fetch.mock.calls[0]![1].headers.authorization).toBe('Bearer TOKEN-SECRETO');
    expect(first!.search).not.toContain('TOKEN-SECRETO');
  });

  it.each([
    [401, { error: { code: 190, message: 'Invalid TOKEN-SECRETO' } }, /token/i],
    [403, { error: { code: 200, message: 'Permissions error' } }, /permiso/i],
    [500, {}, /500/],
    [400, { error: { code: 100, message: 'Invalid TOKEN-SECRETO' } }, /\*\*\*/],
  ])('si Meta responde %s explica el motivo sin mostrar el token', async (status, data, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(status, data)));
    const error = await adapter.listTemplates(channel()).catch((e: Error) => e);
    expect((error as Error).message).toMatch(expected);
    expect((error as Error).message).not.toContain('TOKEN-SECRETO');
  });

  it.each([
    ['hay página siguiente pero sin cursor', { data: [], paging: { next: 'https://graph.facebook.com/x' } }, /incompleta/],
    ['la respuesta no trae la lista', { paging: {} }, /no entregó/],
    ['las páginas no se acaban', { data: [], paging: { cursors: { after: 'X' }, next: 'https://graph.facebook.com/x' } }, /demasiadas/],
  ])('falla en vez de dar una lista a medias si %s', async (_n, data, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => reply(200, data)));
    await expect(adapter.listTemplates(channel())).rejects.toThrow(expected);
  });

  it.each([
    ['la petición no se puede hacer', () => Promise.reject(new TypeError('Headers.append: "Bearer TOKEN-SECRETO" is an invalid header value.'))],
    ['Meta lo repite en su error', () => reply(400, { error: { code: 100, message: 'Bad TOKEN-SECRETO' } })],
  ])('al enviar, el token no sale en el error si %s', async (_n, answer) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(answer));
    const error = await adapter.send(channel(), { recipient: '57300' }, { type: 'TEXT', body: 'hola' }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('TOKEN-SECRETO');
  });

  it('si Meta no contesta lo dice en español', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    await expect(adapter.listTemplates(channel())).rejects.toThrow('Meta no respondió');
  });

  it('envía la plantilla con su idioma y sus componentes', async () => {
    const fetch = vi.fn().mockImplementation(() => reply(200, { messages: [{ id: 'wamid.1' }] }));
    vi.stubGlobal('fetch', fetch);
    const components = [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }];
    await adapter.send(channel(), { recipient: '57300' }, { type: 'TEMPLATE', templateName: 'aviso', templateLanguage: 'en_US', templateComponents: components });
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({ type: 'template', template: { name: 'aviso', language: { code: 'en_US' }, components } });
  });
});

describe('ChannelsService: plantillas por cuenta de WhatsApp', () => {
  function setup(rows: unknown[] = []) {
    const findMany = vi.fn().mockResolvedValue(rows);
    const service = new ChannelsService({ channelConnection: { findMany } } as never, crypto as never, {} as never, []);
    return { service, findMany };
  }

  it('un canal simulado usa las plantillas locales', () => {
    expect(setup().service.templateScope(channel({ settings: { simulated: true }, credentials: null }))).toEqual({ kind: 'local' });
  });

  it('un canal real usa las de su WABA', () => {
    expect(setup().service.templateScope(channel())).toEqual({ kind: 'waba', wabaId: 'waba-1' });
  });

  it.each([
    ['sin WABA', { credentials: sealed({ accessToken: 't' }) }],
    ['de otro tipo', { type: 'INSTAGRAM' }],
  ])('un canal real %s no ofrece plantillas', (_n, over) => {
    expect(setup().service.templateScope(channel(over))).toEqual({ kind: 'none' });
  });

  it('agrupa los números reales de la empresa por cuenta de WhatsApp', async () => {
    const { service, findMany } = setup([
      channel(),
      channel({ id: 'ch2', name: 'Soporte' }),
      channel({ id: 'ch3', name: 'Sin cuenta', credentials: sealed({ accessToken: 't' }) }),
      channel({ id: 'ch4', name: 'Demo', settings: { simulated: true } }),
    ]);
    const accounts = await service.whatsappAccounts('acc');
    expect(accounts.map((a) => [a.wabaId, a.channels.map((c) => c.name)])).toEqual([
      ['waba-1', ['Ventas', 'Soporte']],
      [null, ['Sin cuenta']],
    ]);
    expect(findMany.mock.calls[0]![0].where).toMatchObject({ accountId: 'acc', type: 'WHATSAPP' });
  });
});
