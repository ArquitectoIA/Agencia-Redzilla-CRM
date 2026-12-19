import { BadRequestException, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped, CurrentUser, PermitidoBloqueada, type AuthUser } from '../../common/decorators/auth.decorators.js';
import { BienvenidaService } from './bienvenida.service.js';
import { PrimerosPasosService } from './primeros-pasos.service.js';
import { VideosVistosService } from './videos-vistos.service.js';

const videoIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

/** Ayuda: qué videos de «Aprende» vio la persona. Cualquier miembro marca los suyos. Sigue abierta con la cuenta bloqueada por falta de pago (A4): la ayuda no se cierra. */
@PermitidoBloqueada()
@Controller('ayuda')
export class AyudaController {
  constructor(
    private readonly vistos: VideosVistosService,
    private readonly bienvenida: BienvenidaService,
    private readonly primerosPasos: PrimerosPasosService,
  ) {}

  /** C1: la persona ya vio la bienvenida. Es de la persona, no de una cuenta: no lleva X-Account-Id y solo toca su propia fila. */
  @Post('bienvenida/vista')
  @HttpCode(200)
  bienvenidaVista(@CurrentUser() user: AuthUser) {
    return this.bienvenida.marcarVista(user.id);
  }

  /** C4: la persona terminó o saltó el tour. Igual que la bienvenida: es suya, sin X-Account-Id, y solo toca su fila. */
  @Post('tour/visto')
  @HttpCode(200)
  tourVisto(@CurrentUser() user: AuthUser) {
    return this.bienvenida.marcarTourVisto(user.id);
  }

  /** C2: la lista «Primeros pasos» de la cuenta activa. Solo propietario y administrador la ven; para los demás, vacía. */
  @AccountScoped()
  @Get('primeros-pasos')
  estadoPrimerosPasos() {
    return this.primerosPasos.estado();
  }

  /** C2: se abrió la pantalla de IA. Cumple «revisar la IA» y «conocer a Redzy». */
  @AccountScoped()
  @Post('primeros-pasos/ia')
  @HttpCode(200)
  iaRevisada() {
    return this.primerosPasos.iaRevisada();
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
