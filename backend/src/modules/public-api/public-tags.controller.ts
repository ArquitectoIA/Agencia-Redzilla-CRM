import { Controller, Get, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/auth.decorators.js';
import { TagsService } from '../tags/tags.service.js';
import { ApiKeyGuard, RequireScope } from './api-key.guard.js';

/** Etiquetas de la cuenta de la llave, solo lectura. */
@Public()
@UseGuards(ApiKeyGuard)
@RequireScope('tags:read')
@Controller('v1/tags')
export class PublicTagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  async list() {
    const tags = await this.tags.list();
    // Contrato propio: solo lo acordado, no el modelo interno.
    return { data: tags.map((tag) => ({ id: tag.id, name: tag.name, color: tag.color, category: tag.category })) };
  }
}
