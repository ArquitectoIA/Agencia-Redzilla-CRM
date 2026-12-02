import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { PushService } from './push.service.js';

/** Los servicios push de los navegadores siempre usan https; cualquier otra cosa se rechaza. */
const endpoint = z.string().url().max(2048).refine((v) => v.startsWith('https://'), 'El endpoint debe ser https');

const subscribeSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
  userAgent: z.string().max(512).optional(),
});
const unsubscribeSchema = z.object({ endpoint });

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @AccountScoped()
  @Get('public-key')
  publicKey() {
    return this.push.publicKey();
  }

  /** Para la pestaña Equipo: quién tiene avisos activados. Solo quien administra o gestiona el equipo. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('members')
  members() {
    return this.push.membersStatus();
  }

  @AccountScoped()
  @Post('subscriptions')
  subscribe(@Body({ schema: subscribeSchema }) body: z.infer<typeof subscribeSchema>) {
    return this.push.subscribe(body);
  }

  @AccountScoped()
  @HttpCode(204)
  @Delete('subscriptions')
  async unsubscribe(@Body({ schema: unsubscribeSchema }) body: z.infer<typeof unsubscribeSchema>) {
    await this.push.unsubscribe(body.endpoint);
  }
}
