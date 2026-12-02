import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../common/decorators/auth.decorators.js';
import { IdentityService } from '../identity/identity.service.js';
import { ApiKeyGuard, RequireScope } from './api-key.guard.js';
import { toPublicPerson } from './public-person.js';

const listQuery = z.object({
  search: z.string().max(80).optional(),
  cursor: z.string().max(64).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/**
 * Personas de la cuenta de la llave, solo lectura. `@Public()` salta el guard de sesión (JWT);
 * `ApiKeyGuard` autentica con la llave y fija la cuenta, de modo que `IdentityService` filtra por ella.
 */
@Public()
@UseGuards(ApiKeyGuard)
@RequireScope('people:read')
@Controller('v1/people')
export class PublicPeopleController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  async list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    const { items, nextCursor } = await this.identity.list(query);
    return { data: items.map(toPublicPerson), nextCursor };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const person = await this.identity.get(id);
    // Una persona fusionada en otra ya no existe para el tercero, igual que en la lista.
    if (person.mergedIntoId) throw new NotFoundException('Persona no encontrada');
    return toPublicPerson(person);
  }
}
