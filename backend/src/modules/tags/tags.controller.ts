import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { TagsService } from './tags.service.js';

const tagSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  category: z.string().max(30).optional(),
});
/** Al crear, `system: true` la hace una etiqueta del sistema propia. Solo se manda al crear: editar no la cambia de grupo. */
const crearSchema = tagSchema.extend({ system: z.boolean().optional() });

@Controller('tags')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @AccountScoped()
  @Get()
  list() {
    return this.tags.list();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post()
  create(@Body({ schema: crearSchema }) body: z.infer<typeof crearSchema>) {
    return this.tags.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: tagSchema.partial() }) body: Partial<z.infer<typeof tagSchema>>) {
    return this.tags.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/restaurar')
  @HttpCode(200)
  restore(@Param('id') id: string) {
    return this.tags.restore(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.tags.remove(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('persons/:personId/:tagId')
  @HttpCode(200)
  tag(@Param('personId') personId: string, @Param('tagId') tagId: string) {
    const { accountId, userId } = TenantContext.current();
    return this.tags.tagPerson(accountId, personId, tagId, 'MANUAL', { userId });
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete('persons/:personId/:tagId')
  @HttpCode(204)
  untag(@Param('personId') personId: string, @Param('tagId') tagId: string) {
    return this.tags.untagPerson(personId, tagId);
  }
}
