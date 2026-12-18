import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { ejecutarSchema, pedirSchema, type EjecutarInput, type PedirInput } from './redzy.schemas.js';
import { RedzyRegistroService } from './redzy-registro.service.js';
import { RedzyService } from './redzy.service.js';

/** Redzy, la asistente (D1). El observador no entra; cada acción repite los roles de la ruta que ya existe a mano. */
@Controller('redzy')
export class RedzyController {
  constructor(
    private readonly redzy: RedzyService,
    private readonly registro: RedzyRegistroService,
  ) {}

  /** Entiende la frase y muestra qué haría. No cambia nada. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('pedir')
  pedir(@Body({ schema: pedirSchema }) body: PedirInput) {
    return this.redzy.pedir(body);
  }

  /** Ejecuta lo que la persona aprobó con «Sí, hazlo». */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('ejecutar')
  ejecutar(@Body({ schema: ejecutarSchema }) body: EjecutarInput) {
    return this.redzy.ejecutar(body);
  }

  /** «Lo que hizo Redzy» (D2): las acciones de la cuenta con quién las aprobó. Un asesor ve solo las suyas. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get('acciones')
  acciones() {
    return this.registro.listar();
  }

  /** Deshace una acción de Redzy: quien la aprobó, o el dueño o administrador, hasta 7 días después. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('acciones/:id/deshacer')
  deshacer(@Param('id') id: string) {
    return this.registro.deshacer(id);
  }
}
