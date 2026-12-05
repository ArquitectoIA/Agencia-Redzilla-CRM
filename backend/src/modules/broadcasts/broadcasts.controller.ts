import { Controller, Get } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsService } from './broadcasts.service.js';

@Controller('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly broadcasts: BroadcastsService,
    private readonly access: BroadcastsAccessService,
  ) {}

  /** Lo que la pantalla necesita para mostrar u ocultar la sección: cualquier miembro puede preguntarlo. */
  @AccountScoped()
  @Get('access')
  getAccess() {
    return this.access.access();
  }

  @AccountScoped()
  @Get()
  async list() {
    await this.access.assertCanSend();
    return this.broadcasts.list();
  }
}
