import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';
import { createSchema, definitionSchema, type CreateInput, type Definition } from './definition.schema.js';

@Controller('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly broadcasts: BroadcastsService,
    private readonly access: BroadcastsAccessService,
    private readonly lifecycle: BroadcastLifecycleService,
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

  /** Qué falta y cuántos reciben o quedan fuera. No escribe nada (R37). */
  @AccountScoped()
  @HttpCode(200)
  @Post('preview')
  async preview(@Body({ schema: definitionSchema }) body: Definition) {
    await this.access.assertCanSend();
    return this.lifecycle.preview(body);
  }

  /** Enviar ahora (sin `at`) o programar (con `at`): no hay borradores (R37). */
  @AccountScoped()
  @Post()
  async create(@Body({ schema: createSchema }) body: CreateInput) {
    await this.access.assertCanSend();
    return this.lifecycle.create(body);
  }

  @AccountScoped()
  @Post(':id/cancel')
  async cancel(@Param('id') id: string) {
    await this.access.assertCanSend();
    return this.lifecycle.cancel(id);
  }

  @AccountScoped()
  @Get(':id')
  async get(@Param('id') id: string) {
    await this.access.assertCanSend();
    return this.broadcasts.get(id);
  }
}
