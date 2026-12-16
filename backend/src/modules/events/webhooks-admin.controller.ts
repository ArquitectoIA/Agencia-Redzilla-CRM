import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { WebhooksAdminService } from './webhooks-admin.service.js';
import { WEBHOOK_EVENT_TYPES } from './webhook-events.js';

const eventsSchema = z
  .array(z.enum(WEBHOOK_EVENT_TYPES))
  .min(1, 'Elige al menos un evento')
  .transform((events) => [...new Set(events)]);
const urlSchema = z.string().trim().min(1, 'Escribe la dirección').max(500).url('La dirección no es válida');
const descriptionSchema = z.string().trim().max(120);

export const createWebhookSchema = z.object({ url: urlSchema, events: eventsSchema, description: descriptionSchema.optional() });
export const updateWebhookSchema = z
  .object({ url: urlSchema, events: eventsSchema, description: descriptionSchema.nullable(), isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que cambiar');
const deliveriesQuery = z.object({ cursor: z.string().max(64).optional(), take: z.coerce.number().int().min(1).max(100).optional() });

/** Webhooks salientes de la cuenta: solo propietario y administrador, con sesión de persona. */
@Controller('webhook-endpoints')
export class WebhooksAdminController {
  constructor(private readonly webhooks: WebhooksAdminService) {}

  @AccountScoped('OWNER', 'ADMIN')
  @Get('events')
  events() {
    return this.webhooks.catalog();
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Get()
  list() {
    return this.webhooks.list();
  }

  /** Devuelve el secreto de firma una sola vez. */
  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  create(@Body({ schema: createWebhookSchema }) body: z.infer<typeof createWebhookSchema>) {
    return this.webhooks.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateWebhookSchema }) body: z.infer<typeof updateWebhookSchema>) {
    return this.webhooks.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.webhooks.remove(id);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Post(':id/test')
  @HttpCode(200)
  test(@Param('id') id: string) {
    return this.webhooks.test(id);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Get(':id/deliveries')
  deliveries(@Param('id') id: string, @Query({ schema: deliveriesQuery }) query: z.infer<typeof deliveriesQuery>) {
    return this.webhooks.deliveries(id, query);
  }
}
