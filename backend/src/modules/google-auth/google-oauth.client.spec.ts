import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
import { GoogleOAuthClient } from './google-oauth.client.js';
import { challengeOf, newFlow } from './google-state.js';

vi.mock('../../config/env.js', () => ({ env: vi.fn() }));

const base = { GOOGLE_CLIENT_ID: 'cliente-1', GOOGLE_CLIENT_SECRET: 'secreto-1', APP_URL: 'https://app.redzilla.test/', GOOGLE_OAUTH_BASE_URL: 'http://localhost:4403', NODE_ENV: 'test' };
const con = (cambios: Record<string, unknown> = {}) => vi.mocked(env).mockReturnValue({ ...base, ...cambios } as never);

describe('Cliente real de Google (A8)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('la ida pide el selector de cuentas, PKCE S256 con el reto del verificador y la vuelta exacta a Redzy', () => {
    con({ NODE_ENV: 'production' });
    const flow = newFlow('login');
    const url = new URL(new GoogleOAuthClient().authorizationUrl({ state: flow.state, nonce: flow.nonce, challenge: challengeOf(flow.verifier) }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const q = url.searchParams;
    expect(q.get('prompt')).toBe('select_account');
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('code_challenge')).toBe(createHash('sha256').update(flow.verifier).digest('base64url'));
    expect(q.get('code_challenge')).not.toBe(flow.verifier);
    expect(q.get('redirect_uri')).toBe('https://app.redzilla.test/api/auth/google/callback');
    expect(q.get('scope')).toBe('openid email profile');
    expect(q.get('state')).toBe(flow.state);
    expect(q.get('nonce')).toBe(flow.nonce);
  });

  it('en producción ignora el Google de pruebas, también al cambiar el código', async () => {
    con({ NODE_ENV: 'production' });
    const pedidos: { url: string; body: URLSearchParams }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      pedidos.push({ url: String(url), body: init?.body as URLSearchParams });
      return new Response(JSON.stringify({}), { status: 200 });
    });
    const cliente = new GoogleOAuthClient();
    await cliente.exchange('codigo', 'verificador');
    expect(pedidos[0]!.url).toBe('https://oauth2.googleapis.com/token');
    expect(cliente.issuers).not.toContain('http://localhost:4403');
    expect(pedidos[0]!.body.get('code_verifier')).toBe('verificador');
    expect(pedidos[0]!.body.get('client_secret')).toBe('secreto-1');
    expect(pedidos[0]!.body.get('grant_type')).toBe('authorization_code');
    expect(pedidos[0]!.body.get('redirect_uri')).toBe('https://app.redzilla.test/api/auth/google/callback');
  });

  it('fuera de producción sí usa el Google de pruebas, y sin llaves no está configurado', () => {
    con();
    const cliente = new GoogleOAuthClient();
    expect(new URL(cliente.authorizationUrl({ state: 's', nonce: 'n', challenge: 'c' })).origin).toBe('http://localhost:4403');
    expect(cliente.issuers).toContain('http://localhost:4403');
    expect(cliente.isConfigured()).toBe(true);
    con({ GOOGLE_CLIENT_SECRET: '' });
    expect(cliente.isConfigured()).toBe(false);
  });
});
