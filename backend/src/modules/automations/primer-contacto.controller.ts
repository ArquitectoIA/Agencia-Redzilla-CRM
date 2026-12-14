import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { PrimerContactoService } from './primer-contacto.service.js';

/** Iniciar con un flujo un chat en el que la persona aún no ha escrito. También los asesores; el observador no. */
@Controller('conversations/:id/first-contact/flows')
export class PrimerContactoController {
  constructor(private readonly primerContacto: PrimerContactoService) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get()
  flows(@Param('id') id: string) {
    return this.primerContacto.flows(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':flowId')
  @HttpCode(200)
  run(@Param('id') id: string, @Param('flowId') flowId: string) {
    return this.primerContacto.run(id, flowId);
  }
}
