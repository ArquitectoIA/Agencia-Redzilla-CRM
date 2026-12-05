import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastDraftsService } from './drafts.service.js';
import { draftSchema, updateDraftSchema, type Draft, type UpdateDraft } from './draft.schema.js';

@Controller('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly broadcasts: BroadcastsService,
    private readonly drafts: BroadcastDraftsService,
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

  @AccountScoped()
  @Post()
  async create(@Body({ schema: draftSchema }) body: Draft) {
    await this.access.assertCanSend();
    return this.drafts.create(body);
  }

  @AccountScoped()
  @Get(':id/readiness')
  async readiness(@Param('id') id: string) {
    await this.access.assertCanSend();
    return this.drafts.readiness(id);
  }

  @AccountScoped()
  @Get(':id')
  async get(@Param('id') id: string) {
    await this.access.assertCanSend();
    return this.broadcasts.get(id);
  }

  @AccountScoped()
  @Put(':id')
  async update(@Param('id') id: string, @Body({ schema: updateDraftSchema }) body: UpdateDraft) {
    await this.access.assertCanSend();
    return this.drafts.update(id, body);
  }
}
