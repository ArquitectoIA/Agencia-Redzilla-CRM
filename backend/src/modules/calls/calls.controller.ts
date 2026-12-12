import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { CallsService } from './calls.service.js';

/** El audio (SDP) que arma el navegador: texto que empieza por `v=0`, con un tope de tamaño. */
export const sdpSchema = z.object({ sdp: z.string().min(10).max(20_000).startsWith('v=0') });

/**
 * Llamadas de WhatsApp que entran. Todo va con la cuenta y la persona del token; el servicio decide quién puede qué
 * (contestar pide poder escribir; el observador solo ve la lista).
 */
@Controller('calls')
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  /** La oferta de audio de Meta, solo para quien puede contestar y mientras la llamada suena. */
  @AccountScoped()
  @Header('Cache-Control', 'no-store')
  @Get(':id/oferta')
  oferta(@Param('id') id: string) {
    return this.calls.oferta(TenantContext.current(), id);
  }

  @AccountScoped()
  @Post(':id/responder')
  @HttpCode(204)
  async responder(@Param('id') id: string, @Body({ schema: sdpSchema }) body: z.infer<typeof sdpSchema>) {
    await this.calls.responder(TenantContext.current(), id, body.sdp);
  }

  @AccountScoped()
  @Post(':id/audio-conectado')
  @HttpCode(204)
  async audioConectado(@Param('id') id: string, @Body({ schema: sdpSchema }) body: z.infer<typeof sdpSchema>) {
    await this.calls.confirmarAudio(TenantContext.current(), id, body.sdp);
  }

  @AccountScoped()
  @Post(':id/rechazar')
  @HttpCode(204)
  async rechazar(@Param('id') id: string) {
    await this.calls.rechazar(TenantContext.current(), id);
  }

  @AccountScoped()
  @Post(':id/colgar')
  @HttpCode(204)
  async colgar(@Param('id') id: string) {
    await this.calls.colgar(TenantContext.current(), id);
  }

  /** Las llamadas de una persona, de la más nueva a la más vieja (sección «Llamadas» de la ficha). */
  @AccountScoped()
  @Get('persona/:personId')
  deLaPersona(@Param('personId') personId: string) {
    return this.calls.listarDePersona(TenantContext.current(), personId);
  }
}
