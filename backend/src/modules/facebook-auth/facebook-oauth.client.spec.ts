import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { FacebookOAuthClient } from './facebook-oauth.client.js';

vi.mock('../../config/env.js', () => ({ env: vi.fn() }));

const base = { META_APP_ID: '123456', META_APP_SECRET: 'secreto-meta', META_GRAPH_VERSION: 'v23.0', APP_URL: 'https://app.redzilla.test/', FACEBOOK_OAUTH_BASE_URL: 'http://localhost:4404', NODE_ENV: 'test' };
const con = (cambios: Record<string, unknown> = {}) => vi.mocked(env).mockReturnValue({ ...base, ...cambios } as never);

describe('Cliente real de Facebook (A9)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('la ida pide solo nombre y correo, con la misma aplicación de Meta y la vuelta exacta a Redzy', () => {
    con({ NODE_ENV: 'production' });
    const url = new URL(new FacebookOAuthClient().authorizationUrl({ state: 'estado-1' }));
    expect(url.origin + url.pathname).toBe('https://www.facebook.com/v23.0/dialog/oauth');
    expect(url.searchParams.get('client_id')).toBe('123456');
    expect(url.searchParams.get('scope')).toBe('public_profile,email');
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.redzilla.test/api/auth/facebook/callback');
    expect(url.searchParams.get('state')).toBe('estado-1');
    expect(url.searchParams.get('response_type')).toBe('code');
  });

  it('en producción ignora el Facebook de pruebas; el secreto va en el cuerpo y el token en el encabezado, con su prueba firmada', async () => {
    con({ NODE_ENV: 'production' });
    const pedidos: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      pedidos.push({ url: String(url as string), init });
      return new Response(JSON.stringify(String(url as string).includes('/me') ? { id: '77', name: 'Ana' } : { access_token: 'token-de-ana' }), { status: 200 });
    });
    expect(await new FacebookOAuthClient().fetchProfile('codigo')).toEqual({ id: '77', name: 'Ana' });
    expect(pedidos[0]!.url).toBe('https://graph.facebook.com/v23.0/oauth/access_token');
    const cuerpo = pedidos[0]!.init!.body as URLSearchParams;
    expect(cuerpo.get('client_secret')).toBe('secreto-meta');
    expect(cuerpo.get('code')).toBe('codigo');
    expect(cuerpo.get('redirect_uri')).toBe('https://app.redzilla.test/api/auth/facebook/callback');
    const perfil = new URL(pedidos[1]!.url);
    expect(perfil.origin + perfil.pathname).toBe('https://graph.facebook.com/v23.0/me');
    expect(perfil.searchParams.get('appsecret_proof')).toBe(createHmac('sha256', 'secreto-meta').update('token-de-ana').digest('hex'));
    expect(pedidos[1]!.url).not.toContain('token-de-ana');
    expect(pedidos[1]!.url).not.toContain('secreto-meta');
    expect((pedidos[1]!.init!.headers as Record<string, string>).authorization).toBe('Bearer token-de-ana');
  });

  it('si Facebook rechaza el código o el perfil, devuelve nada y no revienta', async () => {
    con();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 400 }));
    expect(await new FacebookOAuthClient().fetchProfile('malo')).toBeNull();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 't' }), { status: 200 })).mockResolvedValueOnce(new Response('x', { status: 500 }));
    expect(await new FacebookOAuthClient().fetchProfile('malo')).toBeNull();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('sin red'));
    expect(await new FacebookOAuthClient().fetchProfile('malo')).toBeNull();
  });

  it('con aplicación propia para el ingreso, usa su identificador y su secreto y no los de WhatsApp', async () => {
    con({ NODE_ENV: 'production', FACEBOOK_LOGIN_APP_ID: '999', FACEBOOK_LOGIN_APP_SECRET: 'secreto-ingreso' });
    const cliente = new FacebookOAuthClient();
    expect(cliente.isConfigured()).toBe(true);
    expect(new URL(cliente.authorizationUrl({ state: 's' })).searchParams.get('client_id')).toBe('999');
    const pedidos: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      pedidos.push({ url: String(url as string), init });
      return new Response(JSON.stringify(String(url as string).includes('/me') ? { id: '1', name: 'Ana' } : { access_token: 'tk' }), { status: 200 });
    });
    await cliente.fetchProfile('codigo');
    const cuerpo = pedidos[0]!.init!.body as URLSearchParams;
    expect(cuerpo.get('client_id')).toBe('999');
    expect(cuerpo.get('client_secret')).toBe('secreto-ingreso');
    expect(new URL(pedidos[1]!.url).searchParams.get('appsecret_proof')).toBe(createHmac('sha256', 'secreto-ingreso').update('tk').digest('hex'));
    expect(JSON.stringify(pedidos)).not.toContain('secreto-meta');
  });

  it('el identificador propio no se mezcla con el secreto de WhatsApp: con uno solo de los dos propios, no está configurado', () => {
    con({ FACEBOOK_LOGIN_APP_ID: '999', FACEBOOK_LOGIN_APP_SECRET: '' });
    expect(new FacebookOAuthClient().isConfigured()).toBe(false);
    con({ FACEBOOK_LOGIN_APP_ID: '', FACEBOOK_LOGIN_APP_SECRET: 'solo-secreto' });
    expect(new FacebookOAuthClient().isConfigured()).toBe(false);
  });

  it('fuera de producción sí usa el Facebook de pruebas, y sin la aplicación de Meta no está configurado', () => {
    con();
    const cliente = new FacebookOAuthClient();
    expect(new URL(cliente.authorizationUrl({ state: 's' })).origin).toBe('http://localhost:4404');
    expect(cliente.isConfigured()).toBe(true);
    con({ META_APP_ID: undefined });
    expect(new FacebookOAuthClient().isConfigured()).toBe(false);
    con({ META_APP_SECRET: '' });
    expect(new FacebookOAuthClient().isConfigured()).toBe(false);
  });
});
