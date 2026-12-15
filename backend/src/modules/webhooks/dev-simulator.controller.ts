import { Body, Controller, ForbiddenException, HttpCode, Post } from '@nestjs/common';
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
import { CALLS_QUEUE, jobIdDeLlamada, type CallJob } from '../calls/calls.types.js';

const simulateSchema = z
  .object({
  channelId: z.string(),
  phone: z.string().optional(),
  bsuid: z.string().optional(),
  name: z.string().optional(),
  text: z.string().min(1).max(2000).optional(),
  /** Simula el toque de un botón de una pregunta (E2): el id es el que trae el botón del mensaje enviado. */
  buttonReply: z.object({ id: z.string().min(1).max(256), title: z.string().min(1).max(20) }).optional(),
  /** Simula un clic en un anuncio Click-to-WhatsApp */
  fromAd: z
    .object({
      headline: z.string().default('Anuncio de prueba'),
      body: z.string().optional(),
      sourceId: z.string().default('120200000000000'),
      thumbnailUrl: z.string().url().optional(),
    })
    .optional(),
  })
  .refine((b) => Boolean(b.text) !== Boolean(b.buttonReply), 'Manda un texto o el toque de un botón, no los dos');

const simulateCallSchema = z.object({
  channelId: z.string(),
  phone: z.string().min(5).max(20),
  name: z.string().optional(),
  /** Oferta de audio (SDP) que arma la prueba, por ejemplo con una conexión del propio navegador. */
  sdp: z.string().min(3).max(20_000),
});

const simulateCallEndSchema = z.object({
  channelId: z.string(),
  callId: z.string().min(3).max(120),
  /** Si se manda, la llamada se contestó y duró esos segundos. */
  durationSec: z.number().int().positive().max(86_400).optional(),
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
    @InjectQueue(CALLS_QUEUE) private readonly calls: Queue<CallJob>,
  ) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('simulate/inbound')
  @HttpCode(202)
  async simulate(@Body({ schema: simulateSchema }) body: z.infer<typeof simulateSchema>) {
    if (!env().ENABLE_DEV_TOOLS) throw new ForbiddenException('Herramientas de desarrollo desactivadas');
    const { accountId } = TenantContext.current();
    const channel = await this.channels.findById(accountId, body.channelId);
    if (!channel) throw new ForbiddenException('Canal no encontrado');
    const identifiers: { type: 'PHONE' | 'BSUID' | 'VISIT_ID'; value: string; scope?: string }[] = [];
    if (body.phone) identifiers.push({ type: 'PHONE', value: body.phone });
    if (body.bsuid) identifiers.push({ type: 'BSUID', value: body.bsuid, scope: 'sim-portfolio' });
    if (!identifiers.length) identifiers.push({ type: 'VISIT_ID', value: `sim_${randomUUID()}` });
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
          type: body.buttonReply ? 'INTERACTIVE' : 'TEXT',
          body: body.buttonReply?.title ?? body.text,
          payload: body.buttonReply ? { kind: 'reply', chosenId: body.buttonReply.id } : undefined,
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

  /** Simula que un cliente llama al número: entra por la misma cola que el aviso de Meta. */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('simulate/call')
  @HttpCode(202)
  async simulateCall(@Body({ schema: simulateCallSchema }) body: z.infer<typeof simulateCallSchema>) {
    if (!env().ENABLE_DEV_TOOLS) throw new ForbiddenException('Herramientas de desarrollo desactivadas');
    const { accountId } = TenantContext.current();
    const channel = await this.channels.findById(accountId, body.channelId);
    if (!channel) throw new ForbiddenException('Canal no encontrado');
    const callId = `sim_call_${randomUUID()}`;
    const event = {
      tipo: 'connect' as const,
      accountId,
      channelId: channel.id,
      callId,
      from: { identifiers: [{ type: 'PHONE' as const, value: body.phone }], ...(body.name ? { name: body.name } : {}) },
      timestamp: new Date().toISOString(),
      sdpOffer: body.sdp,
    };
    await this.calls.add('call', { event }, { jobId: jobIdDeLlamada(event), removeOnComplete: 100, removeOnFail: 100 });
    return { accepted: true, callId };
  }

  /** Simula que el cliente cuelga (o que Meta da la llamada por terminada). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post('simulate/call-end')
  @HttpCode(202)
  async simulateCallEnd(@Body({ schema: simulateCallEndSchema }) body: z.infer<typeof simulateCallEndSchema>) {
    if (!env().ENABLE_DEV_TOOLS) throw new ForbiddenException('Herramientas de desarrollo desactivadas');
    const { accountId } = TenantContext.current();
    const channel = await this.channels.findById(accountId, body.channelId);
    if (!channel) throw new ForbiddenException('Canal no encontrado');
    const event = { tipo: 'terminate' as const, accountId, channelId: channel.id, callId: body.callId, status: 'COMPLETED' as const, ...(body.durationSec ? { durationSec: body.durationSec } : {}) };
    await this.calls.add('call', { event }, { jobId: jobIdDeLlamada(event), removeOnComplete: 100, removeOnFail: 100 });
    return { accepted: true };
  }
}
