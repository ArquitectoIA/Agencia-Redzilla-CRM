import type { Response } from 'express';
import { env } from '../../config/env.js';
import { REFRESH_TTL_DAYS } from './auth.service.js';

export const REFRESH_COOKIE = 'redzy_rt';

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env().NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TTL_DAYS * 86_400_000,
  });
}
