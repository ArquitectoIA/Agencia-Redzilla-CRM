import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../common/decorators/auth.decorators.js';
import { InboxService } from '../inbox/inbox.service.js';
import { ApiKeyGuard, RequireScope } from './api-key.guard.js';
import { toPublicConversation } from './public-conversation.js';

const listQuery = z.object({
  status: z.enum(['BOT', 'OPEN', 'RESOLVED']).optional(),
  personId: z.string().max(64).optional(),
  cursor: z.string().max(64).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/** Conversaciones de la cuenta de la llave, solo lectura: el estado, no el contenido de los mensajes. */
@Public()
@UseGuards(ApiKeyGuard)
@RequireScope('conversations:read')
@Controller('v1/conversations')
export class PublicConversationsController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  async list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    const { items, nextCursor } = await this.inbox.listPage(query);
    return { data: items.map(toPublicConversation), nextCursor };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return toPublicConversation(await this.inbox.findOne(id));
  }
}
