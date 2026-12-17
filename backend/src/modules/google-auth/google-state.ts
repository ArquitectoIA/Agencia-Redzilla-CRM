import { randomBytes, createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';

/**
 * A8 · Lo que Redzy recuerda entre «ir a Google» y «volver de Google». Vive en una cookie que solo lee el servidor,
 * dura 10 minutos y se borra al volver. `state` protege de que alguien te mande a entrar a SU cuenta; `nonce`, de que se
 * repita una identidad vieja; `verifier`, de que otro canjee el código (PKCE).
 */
export const GOOGLE_COOKIE = 'redzy_google';
const VIDA_MS = 10 * 60_000;

/** Pantallas a las que puede volver la persona: una lista cerrada, nunca una dirección que llegue en la petición. */
export const ORIGENES = ['login', 'registro'] as const;
export type Origen = (typeof ORIGENES)[number];

export interface GoogleFlow {
  state: string;
  nonce: string;
  verifier: string;
  origen: Origen;
}

const aleatorio = () => randomBytes(32).toString('base64url');

export function newFlow(origen: Origen): GoogleFlow {
  return { state: aleatorio(), nonce: aleatorio(), verifier: aleatorio(), origen };
}

export const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

const BASE64URL = /^[A-Za-z0-9_-]{20,100}$/;

export function parseFlow(raw: unknown): GoogleFlow | null {
  if (typeof raw !== 'string') return null;
  const [state, nonce, verifier, origen, ...resto] = raw.split('.');
  if (resto.length || !state || !nonce || !verifier) return null;
  if (![state, nonce, verifier].every((p) => BASE64URL.test(p))) return null;
  if (!(ORIGENES as readonly string[]).includes(origen ?? '')) return null;
  return { state, nonce, verifier, origen: origen as Origen };
}

const opciones = () => ({
  httpOnly: true,
  secure: env().NODE_ENV === 'production',
  // «lax»: la cookie viaja en la vuelta desde Google (una navegación de arriba a otra), no en peticiones de terceros.
  sameSite: 'lax' as const,
  path: '/api/auth/google',
});

export function setFlowCookie(res: Response, flow: GoogleFlow) {
  res.cookie(GOOGLE_COOKIE, [flow.state, flow.nonce, flow.verifier, flow.origen].join('.'), { ...opciones(), maxAge: VIDA_MS });
}

export function clearFlowCookie(res: Response) {
  res.clearCookie(GOOGLE_COOKIE, opciones());
}

export const readFlow = (req: Request) => parseFlow(req.cookies?.[GOOGLE_COOKIE]);
