import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { Public } from '../../common/decorators/auth.decorators.js';
import { setRefreshCookie } from '../auth/refresh-cookie.js';
import { FacebookAuthService, type CodigoError } from './facebook-auth.service.js';
import { codeSchema, confirmSchema, pendingSchema, startQuerySchema, type CodeInput, type ConfirmInput, type PendingInput, type StartQuery } from './facebook-auth.schemas.js';
import { clearFlowCookie, readFlow, setFlowCookie, type Origen } from './facebook-state.js';

/** Pantallas de Redzy, fijas: la vuelta de Facebook nunca va a una dirección que llegue en la petición. */
const destino = (ruta: string) => `${env().APP_URL.replace(/\/$/, '')}${ruta}`;
const pantallaDeError = (origen: Origen, codigo: CodigoError) => destino(`/${origen}?facebook=${codigo}`);

@Controller('auth/facebook')
export class FacebookAuthController {
  constructor(private readonly facebook: FacebookAuthService) {}

  /** El botón «Continuar con Facebook» abre esta dirección: guarda lo que hay que recordar y manda a Facebook. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('start')
  start(@Query({ schema: startQuerySchema }) q: StartQuery, @Res() res: Response) {
    const inicio = this.facebook.start(q.from);
    if (!inicio) return res.redirect(302, pantallaDeError(q.from, 'no-disponible'));
    setFlowCookie(res, inicio.flow);
    return res.redirect(302, inicio.url);
  }

  /** Facebook devuelve a la persona aquí. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('callback')
  async callback(@Req() req: Request, @Res() res: Response) {
    const flow = readFlow(req);
    clearFlowCookie(res);
    const q = req.query;
    const texto = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2048) : undefined);
    const vuelta = await this.facebook.callback({ code: texto(q.code), state: texto(q.state), error: texto(q.error) }, flow);
    const origen = flow?.origen ?? 'login';
    if (vuelta.tipo === 'error') return res.redirect(302, pantallaDeError(origen, vuelta.codigo));
    if (vuelta.tipo === 'nueva') return res.redirect(302, destino(`/registro/facebook#${vuelta.token}`));
    setRefreshCookie(res, vuelta.refreshToken);
    return res.redirect(302, destino('/ingreso/facebook'));
  }

  @Public()
  // Varias personas de una misma oficina comparten IP: 20 por minuto. El enlace es de 256 bits, no se adivina.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('pending')
  @HttpCode(200)
  pending(@Body({ schema: pendingSchema }) body: PendingInput) {
    return this.facebook.pending(body.token);
  }

  /** Manda el código de 6 dígitos al correo. La respuesta es la misma tenga ese correo cuenta o no. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('code')
  @HttpCode(200)
  async code(@Body({ schema: codeSchema }) body: CodeInput) {
    await this.facebook.sendCode(body);
    return { ok: true };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('confirm')
  @HttpCode(200)
  async confirm(@Body({ schema: confirmSchema }) body: ConfirmInput, @Res({ passthrough: true }) res: Response) {
    const result = await this.facebook.confirm(body);
    setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }
}
