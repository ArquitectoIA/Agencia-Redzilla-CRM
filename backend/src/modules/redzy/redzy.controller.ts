import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { ejecutarSchema, pedirSchema, type EjecutarInput, type PedirInput } from './redzy.schemas.js';
import { RedzyService } from './redzy.service.js';

/** Redzy, la asistente (D1). El observador no entra; cada acción repite los roles de la ruta que ya existe a mano. */
@Controller('redzy')
export class RedzyController {
  constructor(private readonly redzy: RedzyService) {}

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
}
