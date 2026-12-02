import { Body, Controller, Get, HttpStatus, NotFoundException, Param, Post, Query, Res, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../../common/decorators/auth.decorators.js';
import { IdentityService } from '../identity/identity.service.js';
import { ApiKeyGuard, RequireScope } from './api-key.guard.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { toPublicPerson } from './public-person.js';

export const listPeopleQuery = z.object({
  search: z.string().max(80).optional(),
  cursor: z.string().max(64).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

export const createPersonSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(1).max(30).optional(),
    email: z.string().trim().email().max(254).optional(),
  })
  .refine((body) => body.phone || body.email, { message: 'Escribe un teléfono o un correo' });

/**
 * Personas de la cuenta de la llave. `@Public()` salta el guard de sesión (JWT);
 * `ApiKeyGuard` autentica con la llave y fija la cuenta, de modo que `IdentityService` filtra por ella.
 */
@Public()
@UseGuards(ApiKeyGuard)
@RequireScope('people:read')
@Controller('v1/people')
export class PublicPeopleController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  async list(@Query({ schema: listPeopleQuery }) query: z.infer<typeof listPeopleQuery>) {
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

  /**
   * Crea una persona sin dueño. Si el teléfono o el correo ya pertenecen a una persona de la cuenta,
   * no duplica: devuelve esa persona con 200. Exige `Idempotency-Key`.
   */
  @RequireScope('people:write')
  @UseInterceptors(IdempotencyInterceptor)
  @Post()
  async create(@Body({ schema: createPersonSchema }) body: z.infer<typeof createPersonSchema>, @Res({ passthrough: true }) res: Response) {
    const { personId, created } = await this.identity.createUnowned(body);
    const person = await this.identity.get(personId);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return toPublicPerson(person);
  }
}
