import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { ChannelsService } from './channels.service.js';

export const createSchema = z.object({
  type: z.enum(['WHATSAPP', 'WEBCHAT', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK']),
  name: z.string().trim().min(2),
  externalId: z.string().optional(),
  displayIdentifier: z.string().optional(),
  accessToken: z.string().optional(),
  wabaId: z.string().trim().optional(),
  simulated: z.boolean().optional(),
});

export const updateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  displayIdentifier: z.string().optional(),
  accessToken: z.string().optional(),
  wabaId: z.string().trim().optional(),
  status: z.enum(['CONNECTED', 'DISCONNECTED']).optional(),
});

@Controller('channels')
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @AccountScoped()
  @Get()
  list() {
    return this.channels.list();
  }

  /** La conexión con Meta es solo para administradores (PDF: «Ajustes de la cuenta»). */
  @AccountScoped('OWNER', 'ADMIN')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.channels.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>) {
    return this.channels.update(id, body);
  }
}
