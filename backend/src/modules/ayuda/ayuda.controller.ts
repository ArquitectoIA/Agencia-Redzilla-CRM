import { BadRequestException, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped, CurrentUser, PermitidoBloqueada, type AuthUser } from '../../common/decorators/auth.decorators.js';
import { BienvenidaService } from './bienvenida.service.js';
import { VideosVistosService } from './videos-vistos.service.js';

const videoIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

/** Ayuda: qué videos de «Aprende» vio la persona. Cualquier miembro marca los suyos. Sigue abierta con la cuenta bloqueada por falta de pago (A4): la ayuda no se cierra. */
@PermitidoBloqueada()
@Controller('ayuda')
export class AyudaController {
  constructor(
    private readonly vistos: VideosVistosService,
    private readonly bienvenida: BienvenidaService,
  ) {}

  /** C1: la persona ya vio la bienvenida. Es de la persona, no de una cuenta: no lleva X-Account-Id y solo toca su propia fila. */
  @Post('bienvenida/vista')
  @HttpCode(200)
  bienvenidaVista(@CurrentUser() user: AuthUser) {
    return this.bienvenida.marcarVista(user.id);
  }

  @AccountScoped()
  @Get('videos-vistos')
  ids() {
    return this.vistos.ids();
  }

  @AccountScoped()
  @Put('videos-vistos/:videoId')
  marcar(@Param('videoId') videoId: string) {
    return this.vistos.marcar(this.validar(videoId));
  }

  @AccountScoped()
  @Delete('videos-vistos/:videoId')
  @HttpCode(200)
  desmarcar(@Param('videoId') videoId: string) {
    return this.vistos.desmarcar(this.validar(videoId));
  }

  private validar(videoId: string) {
    const r = videoIdSchema.safeParse(videoId);
    if (!r.success) throw new BadRequestException('Ese video no es válido');
    return r.data;
  }
}
