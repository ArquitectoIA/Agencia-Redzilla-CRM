import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { env } from '../../config/env.js';
import { ChannelsService } from '../channels/channels.service.js';
import { INBOUND_QUEUE } from '../inbox/inbox.types.js';
import type { InboundJob } from '../inbox/inbound.processor.js';

const simulateSchema = z.object({
  channelId: z.string(),
  phone: z.string().optional(),
  bsuid: z.string().optional(),
  name: z.string().optional(),
  text: z.string().min(1).max(2000),
  /** Simula un clic en un anuncio Click-to-WhatsApp */
  fromAd: z
    .object({
      headline: z.string().default('Anuncio de prueba'),
      body: z.string().optional(),
      sourceId: z.string().default('120200000000000'),
      thumbnailUrl: z.string().url().optional(),
    })
    .optional(),
});

/**
 * Simulador de mensajes entrantes para desarrollo y demos (sin credenciales de Meta).
 * Pasa por la misma cola y el mismo flujo que un webhook real.
 */
@Controller('dev')
export class DevSimulatorController {
  constructor(
    @InjectQueue(INBOUND_QUEUE) private readonly inbound: Queue<InboundJob>,
    private readonly channels: ChannelsService,
  ) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('simulate/inbound')
  @HttpCode(202)
  async simulate(
    @Body({ schema: simulateSchema }) body: z.infer<typeof simulateSchema>,
  ) {
    if (!env().ENABLE_DEV_TOOLS)
      throw new ForbiddenException('Herramientas de desarrollo desactivadas');
    const { accountId } = TenantContext.current();
    const channel = await this.channels.findById(accountId, body.channelId);
    if (!channel) throw new ForbiddenException('Canal no encontrado');
    const identifiers: {
      type: 'PHONE' | 'BSUID' | 'VISIT_ID';
      value: string;
      scope?: string;
    }[] = [];
    if (body.phone) identifiers.push({ type: 'PHONE', value: body.phone });
    if (body.bsuid)
      identifiers.push({
        type: 'BSUID',
        value: body.bsuid,
        scope: 'sim-portfolio',
      });
    if (!identifiers.length)
      identifiers.push({ type: 'VISIT_ID', value: `sim_${randomUUID()}` });
    const externalMessageId = `simin_${randomUUID()}`;
    await this.inbound.add(
      'message',
      {
        kind: 'message',
        message: {
          accountId,
          channelId: channel.id,
          externalMessageId,
          from: { identifiers, name: body.name },
          type: 'TEXT',
          body: body.text,
          referral: body.fromAd
            ? {
                source_type: 'ad',
                source_id: body.fromAd.sourceId,
                headline: body.fromAd.headline,
                body: body.fromAd.body,
                thumbnail_url: body.fromAd.thumbnailUrl,
                ctwa_clid: `sim_clid_${randomUUID().slice(0, 8)}`,
              }
            : undefined,
          timestamp: new Date().toISOString(),
        },
      },
      { jobId: externalMessageId },
    );
    return { accepted: true, externalMessageId };
  }
}
