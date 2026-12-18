import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { env } from '../../config/env.js';

/**
 * A9 · Lo único que habla con Facebook. Aparte para que las pruebas lo cambien por uno falso sin tocar la red.
 * Usa la misma aplicación de Meta que la conexión de WhatsApp (`META_APP_ID` y `META_APP_SECRET`).
 * Fuera de producción, `FACEBOOK_OAUTH_BASE_URL` apunta a un «Facebook» de pruebas; en producción esa variable no cuenta.
 */
@Injectable()
export class FacebookOAuthClient {
  private get base() {
    const { NODE_ENV, FACEBOOK_OAUTH_BASE_URL } = env();
    return NODE_ENV !== 'production' && FACEBOOK_OAUTH_BASE_URL ? FACEBOOK_OAUTH_BASE_URL : '';
  }

  private get graph() {
    return `${this.base || 'https://graph.facebook.com'}/${env().META_GRAPH_VERSION}`;
  }

  get clientId() {
    return env().META_APP_ID ?? '';
  }

  isConfigured() {
    return Boolean(env().META_APP_ID && env().META_APP_SECRET);
  }

  /** Dirección de Redzy a la que Facebook devuelve a la persona. Debe estar registrada tal cual en la app de Meta. */
  get redirectUri() {
    return `${env().APP_URL.replace(/\/$/, '')}/api/auth/facebook/callback`;
  }

  authorizationUrl(p: { state: string }) {
    const url = new URL(this.base ? `${this.base}/dialog/oauth` : `https://www.facebook.com/${env().META_GRAPH_VERSION}/dialog/oauth`);
    url.search = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      // Solo lo básico: nombre y correo. Nada del negocio ni de WhatsApp (eso es otro permiso, de otra pantalla).
      scope: 'public_profile,email',
      state: p.state,
    }).toString();
    return url.toString();
  }

  /** Cambia el código por el perfil de la persona. `null` si Facebook no lo acepta. */
  async fetchProfile(code: string): Promise<Record<string, unknown> | null> {
    const secreto = env().META_APP_SECRET;
    const canje = await fetch(`${this.graph}/oauth/access_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId, client_secret: secreto, redirect_uri: this.redirectUri, code }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!canje?.ok) return null;
    const cuerpo: unknown = await canje.json().catch(() => null);
    const token = cuerpo && typeof cuerpo === 'object' ? (cuerpo as { access_token?: unknown }).access_token : null;
    if (typeof token !== 'string' || !token) return null;

    // El token viaja en el encabezado, no en la dirección; `appsecret_proof` prueba que lo pide el dueño de la aplicación.
    const proof = createHmac('sha256', secreto).update(token).digest('hex');
    const perfil = await fetch(`${this.graph}/me?${new URLSearchParams({ fields: 'id,name,email', appsecret_proof: proof })}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!perfil?.ok) return null;
    const datos: unknown = await perfil.json().catch(() => null);
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Record<string, unknown>) : null;
  }
}
