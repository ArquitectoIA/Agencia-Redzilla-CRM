import { BadRequestException, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped, PermitidoBloqueada } from '../../common/decorators/auth.decorators.js';
import { VideosVistosService } from './videos-vistos.service.js';

const videoIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

/** Ayuda: qué videos de «Aprende» vio la persona. Cualquier miembro marca los suyos. Sigue abierta con la cuenta bloqueada por falta de pago (A4): la ayuda no se cierra. */
@PermitidoBloqueada()
@Controller('ayuda/videos-vistos')
export class AyudaController {
  constructor(private readonly vistos: VideosVistosService) {}

  @AccountScoped()
  @Get()
  ids() {
    return this.vistos.ids();
  }

  @AccountScoped()
  @Put(':videoId')
  marcar(@Param('videoId') videoId: string) {
    return this.vistos.marcar(this.validar(videoId));
  }

  @AccountScoped()
  @Delete(':videoId')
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
