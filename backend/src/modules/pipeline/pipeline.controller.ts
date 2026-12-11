import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { PipelineService } from './pipeline.service.js';

const createSchema = z.object({
  personId: z.string(),
  title: z.string().trim().min(1).max(120),
  value: z.coerce.number().nonnegative().optional(),
  stageId: z.string().optional(),
  pipelineId: z.string().optional(),
  conversationId: z.string().optional(),
  ownerId: z.string().optional(),
});

const moveSchema = z.object({
  stageId: z.string(),
  value: z.coerce.number().nonnegative().optional(),
  lostReason: z.string().optional(),
  lostNote: z.string().max(500).optional(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  value: z.coerce.number().nonnegative().optional(),
  ownerId: z.string().nullable().optional(),
});

const stagesSchema = z.object({
  stages: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1).max(40),
        probability: z.coerce.number().int().min(0).max(100),
        staleDays: z.coerce.number().int().min(1).max(365).default(7),
        isQualified: z.boolean().optional(),
        color: z.string().optional(),
      }),
    )
    .min(1),
});

const boardQuery = z.object({
  pipelineId: z.string().optional(),
  ownerId: z.string().optional(),
  search: z.string().optional(),
  createdFrom: z.string().optional(),
  createdTo: z.string().optional(),
  interactionFrom: z.string().optional(),
  interactionTo: z.string().optional(),
  seenFrom: z.string().optional(),
  seenTo: z.string().optional(),
  channel: z.enum(['WHATSAPP', 'WEBCHAT', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK']).optional(),
  tagId: z.string().optional(),
  onlyStale: z.enum(['true', 'false']).optional(),
  onlyFavorites: z.enum(['true', 'false']).optional(),
  onlyArchived: z.enum(['true', 'false']).optional(),
  ai: z.enum(['on', 'off']).optional(),
});

const addContactsSchema = z.object({ personIds: z.array(z.string()).min(1).max(100), stageId: z.string().optional() });
const availableQuery = z.object({ search: z.string().max(100).optional() });

const probabilidadSchema = z.coerce.number().int().min(0).max(100);
const stageUpdateSchema = z
  .object({ name: z.string().trim().min(1).max(40).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), probability: probabilidadSchema.optional() })
  .refine((b) => b.name || b.color || b.probability !== undefined, 'Indica el nombre, el color o la probabilidad');
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const stageNameSchema = z.object({ name: z.string().trim().min(1).max(40), probability: probabilidadSchema.optional(), kind: z.enum(['OPEN', 'WON', 'LOST', 'FREE']).optional(), color: colorSchema.optional() });
const stageOrderSchema = z.object({ ids: z.array(z.string()).min(1) });
const moveManySchema = z.object({ opportunityIds: z.array(z.string()).min(1).max(1000), toStageId: z.string().min(1) });
const moveAllSchema = z.object({ toStageId: z.string().min(1), opportunityIds: z.array(z.string()).min(1).max(1000).optional() });
const deleteStageQuery = z.object({ moveTo: z.string().optional() });

const orderSchema = z.object({ ids: z.array(z.string()).min(1) });

const pipelineNameSchema = z.object({ name: z.string().trim().min(1).max(60) });
const pipelineCreateSchema = pipelineNameSchema.extend({ channelId: z.string().nullish(), kind: z.enum(['SALES', 'FREE']).optional() });
const pipelineUpdateSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), channelId: z.string().nullable().optional() });

const listQuery = z.object({
  pipelineId: z.string().optional(),
  status: z.enum(['open', 'won', 'lost', 'all']).optional(),
  ownerId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  minValue: z.coerce.number().optional(),
  maxValue: z.coerce.number().optional(),
});

@Controller('pipeline')
export class PipelineController {
  constructor(private readonly pipeline: PipelineService) {}

  @AccountScoped()
  @Get()
  pipelines() {
    return this.pipeline.pipelines();
  }

  @AccountScoped()
  @Get('lost-reasons')
  lostReasons() {
    return this.pipeline.lostReasons();
  }

  @AccountScoped()
  @Get('board')
  board(@Query({ schema: boardQuery }) q: z.infer<typeof boardQuery>) {
    return this.pipeline.board({ ...q, onlyStale: q.onlyStale === 'true', onlyFavorites: q.onlyFavorites === 'true', onlyArchived: q.onlyArchived === 'true' });
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  createPipeline(@Body({ schema: pipelineCreateSchema }) body: z.infer<typeof pipelineCreateSchema>) {
    return this.pipeline.createPipeline(body.name, body.channelId, body.kind);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get(':pipelineId/available-contacts')
  availableContacts(@Param('pipelineId') pipelineId: string, @Query({ schema: availableQuery }) q: z.infer<typeof availableQuery>) {
    return this.pipeline.availableContacts(pipelineId, q.search);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':pipelineId/contacts')
  addContacts(@Param('pipelineId') pipelineId: string, @Body({ schema: addContactsSchema }) body: z.infer<typeof addContactsSchema>) {
    return this.pipeline.addContacts(pipelineId, body.personIds, body.stageId);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Post(':pipelineId/stages')
  addStage(@Param('pipelineId') pipelineId: string, @Body({ schema: stageNameSchema }) body: z.infer<typeof stageNameSchema>) {
    return this.pipeline.addStage(pipelineId, body.name, body.probability, body.kind, body.color);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put(':pipelineId/stages/order')
  reorderStages(@Param('pipelineId') pipelineId: string, @Body({ schema: stageOrderSchema }) body: z.infer<typeof stageOrderSchema>) {
    return this.pipeline.reorderStages(pipelineId, body.ids);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('opportunities/bulk-move')
  moveMany(@Body({ schema: moveManySchema }) body: z.infer<typeof moveManySchema>) {
    return this.pipeline.moveMany(body.opportunityIds, body.toStageId);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('stages/:stageId/move-all')
  moveAllFromStage(@Param('stageId') stageId: string, @Body({ schema: moveAllSchema }) body: z.infer<typeof moveAllSchema>) {
    return this.pipeline.moveAllFromStage(stageId, body.toStageId, body.opportunityIds);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch('stages/:stageId')
  renameStage(@Param('stageId') stageId: string, @Body({ schema: stageUpdateSchema }) body: z.infer<typeof stageUpdateSchema>) {
    return this.pipeline.renameStage(stageId, body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Delete('stages/:stageId')
  deleteStage(@Param('stageId') stageId: string, @Query({ schema: deleteStageQuery }) q: z.infer<typeof deleteStageQuery>) {
    return this.pipeline.deleteStage(stageId, q.moveTo);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put('order')
  reorderPipelines(@Body({ schema: orderSchema }) body: z.infer<typeof orderSchema>) {
    return this.pipeline.reorderPipelines(body.ids);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch(':pipelineId')
  updatePipeline(@Param('pipelineId') pipelineId: string, @Body({ schema: pipelineUpdateSchema }) body: z.infer<typeof pipelineUpdateSchema>) {
    return this.pipeline.updatePipeline(pipelineId, body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Delete(':pipelineId')
  deletePipeline(@Param('pipelineId') pipelineId: string) {
    return this.pipeline.deletePipeline(pipelineId);
  }

  @AccountScoped()
  @Get('opportunities')
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.pipeline.list(query);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('opportunities')
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.pipeline.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch('opportunities/:id/stage')
  move(@Param('id') id: string, @Body({ schema: moveSchema }) body: z.infer<typeof moveSchema>) {
    return this.pipeline.move(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete('opportunities/:id')
  removeOpportunity(@Param('id') id: string) {
    return this.pipeline.removeOpportunity(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch('opportunities/:id')
  update(@Param('id') id: string, @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>) {
    return this.pipeline.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put(':pipelineId/stages')
  stages(@Param('pipelineId') pipelineId: string, @Body({ schema: stagesSchema }) body: z.infer<typeof stagesSchema>) {
    return this.pipeline.upsertStages(pipelineId, body.stages);
  }
}
