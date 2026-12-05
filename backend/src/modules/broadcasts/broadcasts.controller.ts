import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastDraftsService } from './drafts.service.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';
import { scheduleSchema, startSchema, type ScheduleInput, type StartInput } from './lifecycle.schema.js';
import { draftSchema, updateDraftSchema, type Draft, type UpdateDraft } from './draft.schema.js';

@Controller('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly broadcasts: BroadcastsService,
    private readonly drafts: BroadcastDraftsService,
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
  @Get(':id/summary')
  async summary(@Param('id') id: string) {
    await this.access.assertCanSend();
    return this.lifecycle.summary(id);
  }

  @AccountScoped()
  @Post(':id/start')
  async start(@Param('id') id: string, @Body({ schema: startSchema }) body: StartInput) {
    await this.access.assertCanSend();
    return this.lifecycle.start(id, body);
  }

  @AccountScoped()
  @Post(':id/schedule')
  async schedule(@Param('id') id: string, @Body({ schema: scheduleSchema }) body: ScheduleInput) {
    await this.access.assertCanSend();
    return this.lifecycle.schedule(id, body);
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

  @AccountScoped()
  @Put(':id')
  async update(@Param('id') id: string, @Body({ schema: updateDraftSchema }) body: UpdateDraft) {
    await this.access.assertCanSend();
    return this.drafts.update(id, body);
  }
}
