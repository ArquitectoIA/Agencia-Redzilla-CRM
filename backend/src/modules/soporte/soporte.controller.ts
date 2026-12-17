import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { AccountScoped, CurrentUser, PermitidoBloqueada, Public, PlatformAdmin, type AuthUser } from '../../common/decorators/auth.decorators.js';
import {
  enlaceGrupoSchema,
  numeroAsistenciaSchema,
  ordenVideosSchema,
  videoParcialSchema,
  videoSchema,
  type EnlaceGrupoInput,
  type NumeroAsistenciaInput,
  type VideoInput,
  type VideoPatchInput,
} from './soporte.schemas.js';
import { SoporteService } from './soporte.service.js';

/** Panel central, pantalla «Soporte»: pendientes de grupo, número de asistencia y videos. Solo el equipo de la plataforma. */
@PlatformAdmin()
@Controller('admin/soporte')
export class SoporteAdminController {
  constructor(private readonly soporte: SoporteService) {}

  @Get('grupos')
  grupos(@Query('estado') estado?: string) {
    return this.soporte.grupos(estado === 'todos' ? 'todos' : 'pendientes');
  }

  @Put('grupos/:accountId')
  guardarEnlace(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string, @Body({ schema: enlaceGrupoSchema }) body: EnlaceGrupoInput) {
    return this.soporte.guardarEnlace(accountId, body.url, user.id);
  }

  @Get('asistencia')
  async numero() {
    return { numero: await this.soporte.numeroAsistencia() };
  }

  @Put('asistencia')
  guardarNumero(@CurrentUser() user: AuthUser, @Body({ schema: numeroAsistenciaSchema }) body: NumeroAsistenciaInput) {
    return this.soporte.guardarNumero(body.numero, user.id);
  }

  @Get('videos')
  async videos() {
    return { items: await this.soporte.videos() };
  }

  @Post('videos')
  crearVideo(@CurrentUser() user: AuthUser, @Body({ schema: videoSchema }) body: VideoInput) {
    return this.soporte.crearVideo(body, user.id);
  }

  @Put('videos/orden')
  async ordenar(@Body({ schema: ordenVideosSchema }) body: { ids: string[] }) {
    return { items: await this.soporte.ordenarVideos(body.ids) };
  }

  @Patch('videos/:id')
  editarVideo(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: videoParcialSchema }) body: VideoPatchInput) {
    return this.soporte.editarVideo(id, body, user.id);
  }

  @Delete('videos/:id')
  borrarVideo(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.soporte.borrarVideo(id, user.id);
  }
}

/** El número de asistencia se lee sin sesión (lo usa la pantalla de ingreso). */
@Controller('soporte')
export class SoportePublicoController {
  constructor(private readonly soporte: SoporteService) {}

  @Public()
  @Get('asistencia')
  async numero() {
    return { numero: await this.soporte.numeroAsistencia() };
  }
}

/** Los videos de «Aprende» los ve cualquier miembro de cualquier cuenta, también con la cuenta bloqueada: la ayuda no se cierra. */
@PermitidoBloqueada()
@Controller('ayuda/videos')
export class VideosCapacitacionController {
  constructor(private readonly soporte: SoporteService) {}

  @AccountScoped()
  @Get()
  async lista() {
    return { items: await this.soporte.videos() };
  }
}
