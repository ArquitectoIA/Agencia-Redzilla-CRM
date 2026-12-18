import { Injectable } from '@nestjs/common';
import { env } from '../../config/env.js';
import { decodeJwtPayload, GOOGLE_ISSUERS } from './google-claims.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/**
 * A8 · Lo único que habla con Google. Aparte para que las pruebas lo cambien por uno falso sin tocar la red.
 * Fuera de producción, `GOOGLE_OAUTH_BASE_URL` apunta a un «Google» de pruebas; en producción esa variable no cuenta.
 */
@Injectable()
export class GoogleOAuthClient {
  private get base() {
    const { NODE_ENV, GOOGLE_OAUTH_BASE_URL } = env();
    return NODE_ENV !== 'production' && GOOGLE_OAUTH_BASE_URL ? GOOGLE_OAUTH_BASE_URL : '';
  }

  get clientId() {
    return env().GOOGLE_CLIENT_ID;
  }

  /** Quién puede firmar como emisor de la identidad. */
  get issuers() {
    return this.base ? [...GOOGLE_ISSUERS, this.base] : GOOGLE_ISSUERS;
  }

  isConfigured() {
    return Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);
  }

  /** Dirección de Redzy a la que Google devuelve a la persona. Debe estar registrada tal cual en Google Cloud. */
  get redirectUri() {
    return `${env().APP_URL.replace(/\/$/, '')}/api/auth/google/callback`;
  }

  authorizationUrl(p: { state: string; nonce: string; challenge: string }) {
    const url = new URL(this.base ? `${this.base}/auth` : AUTH_URL);
    url.search = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: p.state,
      nonce: p.nonce,
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
      // Siempre el selector de cuentas: en el celular es el del teléfono.
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  /** Cambia el código por la identidad. Devuelve los datos del token o `null` si Google no lo acepta. */
  async exchange(code: string, verifier: string): Promise<Record<string, unknown> | null> {
    const res = await fetch(this.base ? `${this.base}/token` : TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: env().GOOGLE_CLIENT_SECRET,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res?.ok) return null;
    const body: unknown = await res.json().catch(() => null);
    const idToken = body && typeof body === 'object' ? (body as { id_token?: unknown }).id_token : null;
    return decodeJwtPayload(idToken);
  }
}
