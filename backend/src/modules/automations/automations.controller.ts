import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { AutomationsService } from './automations.service.js';
import { graphSchema, triggerSchema } from './automation.types.js';

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  trigger: triggerSchema,
  graph: graphSchema,
  isActive: z.boolean().optional(),
});

@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get()
  list() {
    return this.automations.list();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id')
  get(@Param('id') id: string) {
    return this.automations.get(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.automations.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: createSchema.partial() }) body: Partial<z.infer<typeof createSchema>>) {
    return this.automations.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.automations.remove(id);
  }
}
