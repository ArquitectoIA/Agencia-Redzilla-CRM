import { Body, Controller, Delete, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { API_KEY_SCOPES } from './api-key.js';
import { ApiKeysService } from './api-keys.service.js';

export const createApiKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z
    .array(z.enum(API_KEY_SCOPES))
    .min(1)
    .transform((scopes) => [...new Set(scopes)]),
  // Texto ISO (fecha y hora con desfase, o solo la fecha) convertido a Date después de validar. No se usa
  // z.coerce.date(): la documentación interna (/api/docs, en desarrollo) no puede representar un Date y la
  // API no arrancaba. Ver api-keys.controller.spec.ts.
  expiresAt: z
    .union([z.iso.datetime({ offset: true }), z.iso.date()])
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() > Date.now(), 'La fecha de vencimiento debe estar en el futuro')
    .optional(),
});

const callsQuery = z.object({
  cursor: z.string().max(64).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/** Administración de llaves de API de la cuenta. Con sesión de persona, no con otra llave. */
@Controller('api-keys')
export class ApiKeysController {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly callLog: ApiCallLogService,
  ) {}

  @AccountScoped('OWNER', 'ADMIN')
  @Get()
  list() {
    return this.keys.list();
  }

  /** Devuelve la llave completa una sola vez. */
  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  create(@Body({ schema: createApiKeySchema }) body: z.infer<typeof createApiKeySchema>) {
    return this.keys.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Delete(':id')
  revoke(@Param('id') id: string) {
    return this.keys.revoke(id);
  }

  /** Últimas llamadas de una llave, de la más reciente a la más antigua. */
  @AccountScoped('OWNER', 'ADMIN')
  @Get(':id/calls')
  async calls(@Param('id') id: string, @Query({ schema: callsQuery }) query: z.infer<typeof callsQuery>) {
    const result = await this.callLog.list(TenantContext.current().accountId, id, query);
    if (!result) throw new NotFoundException('Llave no encontrada');
    return result;
  }
}
