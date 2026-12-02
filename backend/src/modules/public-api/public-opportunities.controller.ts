import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../common/decorators/auth.decorators.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { ApiKeyGuard, RequireScope } from './api-key.guard.js';
import { toPublicOpportunity } from './public-opportunity.js';

export const listOpportunitiesQuery = z.object({
  kind: z.enum(['OPEN', 'WON', 'LOST']).optional(),
  personId: z.string().max(64).optional(),
  cursor: z.string().max(64).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/** Oportunidades de la cuenta de la llave, solo lectura. */
@Public()
@UseGuards(ApiKeyGuard)
@RequireScope('opportunities:read')
@Controller('v1/opportunities')
export class PublicOpportunitiesController {
  constructor(private readonly pipeline: PipelineService) {}

  @Get()
  async list(@Query({ schema: listOpportunitiesQuery }) query: z.infer<typeof listOpportunitiesQuery>) {
    const { items, nextCursor } = await this.pipeline.listPage(query);
    return { data: items.map(toPublicOpportunity), nextCursor };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return toPublicOpportunity(await this.pipeline.findOne(id));
  }
}
