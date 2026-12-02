import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { API_KEY_SCOPES } from './api-key.js';
import { ApiKeysService } from './api-keys.service.js';

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z
    .array(z.enum(API_KEY_SCOPES))
    .min(1)
    .transform((scopes) => [...new Set(scopes)]),
  expiresAt: z.coerce
    .date()
    .refine((date) => date.getTime() > Date.now(), 'La fecha de vencimiento debe estar en el futuro')
    .optional(),
});

/** Administración de llaves de API de la cuenta. Con sesión de persona, no con otra llave. */
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @AccountScoped('OWNER', 'ADMIN')
  @Get()
  list() {
    return this.keys.list();
  }

  /** Devuelve la llave completa una sola vez. */
  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.keys.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Delete(':id')
  revoke(@Param('id') id: string) {
    return this.keys.revoke(id);
  }
}
