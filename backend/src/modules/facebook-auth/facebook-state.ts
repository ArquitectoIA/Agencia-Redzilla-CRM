import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { ORIGENES, type Origen } from '../google-auth/google-state.js';

/**
 * A9 · Lo que Redzy recuerda entre «ir a Facebook» y «volver de Facebook»: una cookie que solo lee el servidor, de 10 minutos,
 * que se borra al volver. `state` protege de que alguien te mande a entrar a SU cuenta de Facebook.
 */
export const FACEBOOK_COOKIE = 'redzy_facebook';
const VIDA_MS = 10 * 60_000;

export { ORIGENES };
export type { Origen };

export interface FacebookFlow {
  state: string;
  origen: Origen;
}

export const newFlow = (origen: Origen): FacebookFlow => ({ state: randomBytes(32).toString('base64url'), origen });

const BASE64URL = /^[A-Za-z0-9_-]{20,100}$/;

export function parseFlow(raw: unknown): FacebookFlow | null {
  if (typeof raw !== 'string') return null;
  const [state, origen, ...resto] = raw.split('.');
  if (resto.length || !state || !BASE64URL.test(state)) return null;
  if (!(ORIGENES as readonly string[]).includes(origen ?? '')) return null;
  return { state, origen: origen as Origen };
}

const opciones = () => ({
  httpOnly: true,
  secure: env().NODE_ENV === 'production',
  // «lax»: la cookie viaja en la vuelta desde Facebook (una navegación de arriba a otra), no en peticiones de terceros.
  sameSite: 'lax' as const,
  path: '/api/auth/facebook',
});

export const setFlowCookie = (res: Response, flow: FacebookFlow) => res.cookie(FACEBOOK_COOKIE, `${flow.state}.${flow.origen}`, { ...opciones(), maxAge: VIDA_MS });
export const clearFlowCookie = (res: Response) => res.clearCookie(FACEBOOK_COOKIE, opciones());
export const readFlow = (req: Request) => parseFlow(req.cookies?.[FACEBOOK_COOKIE]);
