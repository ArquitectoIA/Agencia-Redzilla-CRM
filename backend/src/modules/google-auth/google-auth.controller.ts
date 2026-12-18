import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { Public } from '../../common/decorators/auth.decorators.js';
import { setRefreshCookie } from '../auth/refresh-cookie.js';
import { GoogleAuthService, type CodigoError } from './google-auth.service.js';
import { completeSchema, pendingSchema, startQuerySchema, type CompleteInput, type PendingInput, type StartQuery } from './google-auth.schemas.js';
import { clearFlowCookie, readFlow, setFlowCookie, type Origen } from './google-state.js';

/** Pantallas de Redzy, fijas: la vuelta de Google nunca va a una dirección que llegue en la petición. */
const destino = (ruta: string) => `${env().APP_URL.replace(/\/$/, '')}${ruta}`;
const pantallaDeError = (origen: Origen, codigo: CodigoError) => destino(`/${origen}?google=${codigo}`);

@Controller('auth/google')
export class GoogleAuthController {
  constructor(private readonly google: GoogleAuthService) {}

  /** El botón «Continuar con Google» abre esta dirección: guarda lo que hay que recordar y manda a Google. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('start')
  start(@Query({ schema: startQuerySchema }) q: StartQuery, @Res() res: Response) {
    const inicio = this.google.start(q.from);
    if (!inicio) return res.redirect(302, pantallaDeError(q.from, 'no-disponible'));
    setFlowCookie(res, inicio.flow);
    return res.redirect(302, inicio.url);
  }

  /** Google devuelve a la persona aquí. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('callback')
  async callback(@Req() req: Request, @Res() res: Response) {
    const flow = readFlow(req);
    clearFlowCookie(res);
    const q = req.query;
    const texto = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2048) : undefined);
    const vuelta = await this.google.callback({ code: texto(q.code), state: texto(q.state), error: texto(q.error) }, flow);
    const origen = flow?.origen ?? 'login';
    if (vuelta.tipo === 'error') return res.redirect(302, pantallaDeError(origen, vuelta.codigo));
    if (vuelta.tipo === 'nueva') return res.redirect(302, destino(`/registro/google#${vuelta.token}`));
    setRefreshCookie(res, vuelta.refreshToken);
    return res.redirect(302, destino('/ingreso/google'));
  }

  @Public()
  // Varias personas de una misma oficina comparten IP: 20 por minuto. El enlace es de 256 bits, no se adivina.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('pending')
  @HttpCode(200)
  pending(@Body({ schema: pendingSchema }) body: PendingInput) {
    return this.google.pending(body.token);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('complete')
  @HttpCode(200)
  async complete(@Body({ schema: completeSchema }) body: CompleteInput, @Res({ passthrough: true }) res: Response) {
    const result = await this.google.complete(body);
    setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }
}
