import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import type { Request } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Public } from '../../common/decorators/auth.decorators.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { env } from '../../config/env.js';
import { ChannelsService } from '../channels/channels.service.js';
import { WhatsAppCloudAdapter, type WhatsAppWebhook } from '../channels/adapters/whatsapp-cloud.adapter.js';
import { parseCoexistence } from '../channels/adapters/whatsapp-coexistencia.js';
import { avisosDeMeta } from './avisos-de-meta.js';
import { resumenDelWebhook } from './resumen-del-webhook.js';
import { INBOUND_QUEUE } from '../inbox/inbox.types.js';
import type { InboundJob } from '../inbox/inbound.processor.js';
import type { InboundMessage } from '../channels/channel-adapter.js';
import { verifyMetaSignature } from './meta-signature.js';
import { CALLS_QUEUE, jobIdDeLlamada, type CallJob } from '../calls/calls.types.js';

/** Los estados esperan detrás de los mensajes: en BullMQ un número mayor se atiende más tarde y sin prioridad va primero. */
const STATUS_PRIORITY = 10;
/** El historial viejo espera detrás de todo lo que está pasando ahora (mensajes, ecos y estados). */
const HISTORY_PRIORITY = 20;
const jobOpts = { attempts: 5, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: 1000, removeOnFail: 5000 };

/** Webhooks de Meta (WhatsApp Cloud API). */
@Public()
@SkipThrottle()
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    @InjectQueue(INBOUND_QUEUE) private readonly inbound: Queue<InboundJob>,
    private readonly channels: ChannelsService,
    private readonly crypto: CryptoService,
    @InjectQueue(CALLS_QUEUE) private readonly calls: Queue<CallJob>,
  ) {}

  /** Verificación del webhook (hub.challenge). */
  @Get('whatsapp')
  verify(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string) {
    if (mode === 'subscribe' && token && this.crypto.safeEqual(token, env().WHATSAPP_VERIFY_TOKEN)) return challenge;
    throw new ForbiddenException('Token de verificación inválido');
  }

  @Post('whatsapp')
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Body() body: WhatsAppWebhook) {
    const signature = req.headers['x-hub-signature-256'];
    const result = verifyMetaSignature({
      rawBody: req.rawBody ?? Buffer.alloc(0),
      header: typeof signature === 'string' ? signature : undefined,
      secret: env().META_APP_SECRET,
      nodeEnv: env().NODE_ENV,
      allowUnsigned: env().ALLOW_UNSIGNED_WEBHOOKS,
    });
    if (!result.ok) {
      // Registro de seguridad: solo el motivo, nunca el contenido del mensaje.
      this.logger.warn(`Webhook de WhatsApp rechazado: firma inválida (${result.reason})`);
      throw new UnauthorizedException('Firma inválida');
    }
    if (result.unsigned) {
      this.logger.warn('Webhook de WhatsApp aceptado sin verificar la firma: opt-in ALLOW_UNSIGNED_WEBHOOKS activo (solo desarrollo local)');
    }
    const phoneIds = (body.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => c.value?.metadata?.phone_number_id)).filter(Boolean) as string[];
    const map = await this.channels.mapByExternalIds('WHATSAPP', phoneIds);
    // Lo que Meta manda y no llega como mensaje normal queda en el registro (solo el aviso, sin datos personales).
    // El registro nunca puede tumbar el webhook: si algo falla aquí, se sigue procesando igual.
    let resumen: string | null = null;
    try {
      for (const aviso of avisosDeMeta(body, (id) => map.has(id))) this.logger.warn(`WhatsApp: ${aviso}`);
      resumen = resumenDelWebhook(body);
    } catch {
      /* solo es diagnóstico */
    }
    const { messages, statuses } = WhatsAppCloudAdapter.parseWebhook(body, (id) => map.get(id));
    // Una línea por lo que llegó de Meta (tipos y cantidades) y cuántos mensajes se van a encolar. Va ANTES de encolar:
    // si la cola falla, queda constancia de que Meta sí lo mandó. Si «mandó» supera «a encolar», el CRM descartó algo.
    if (resumen) this.logger.log(`WhatsApp: ${resumen}; a encolar: ${messages.length}`);
    await this.inbound.addBulk([
      ...messages.map((message) => ({ name: 'message', data: { kind: 'message' as const, message }, opts: { ...jobOpts, jobId: message.externalMessageId } })),
      ...statuses.map((status) => ({ name: 'status', data: { kind: 'status' as const, status }, opts: { ...jobOpts, priority: STATUS_PRIORITY } })),
    ]);
    // B2 · Coexistencia: lo enviado desde la app del teléfono (eco) y el historial al conectar. Un trabajo por mensaje, con id propio
    // (el eco y el historial de un mismo mensaje no se repiten ni chocan con el mensaje normal).
    const { messages: delTelefono, historia } = parseCoexistence(body, (id) => map.get(id));
    if (delTelefono.length > 0 || historia.length > 0) {
      await this.inbound.addBulk([
        ...delTelefono.map((message) => ({
          name: 'phone',
          data: { kind: 'phone' as const, message },
          opts: { ...jobOpts, jobId: `${message.imported ? 'hist' : 'eco'}-${message.externalMessageId}`, ...(message.imported ? { priority: HISTORY_PRIORITY } : {}) },
        })),
        // El avance no lleva id fijo (dos lotes pueden traer el mismo porcentaje y los dos deben anotarse, sin retroceder nunca).
        ...historia.map((aviso) => ({ name: 'history', data: { kind: 'history' as const, aviso }, opts: { ...jobOpts, priority: STATUS_PRIORITY } })),
      ]);
    }
    // Llamadas que entran: van a su propia cola (el módulo de llamadas las atiende). Mismo aviso de Meta, mismo id de trabajo.
    const llamadas = WhatsAppCloudAdapter.parseCalls(body, (id) => map.get(id));
    if (llamadas.length > 0) {
      await this.calls.addBulk(llamadas.map((event) => ({ name: 'call', data: { event }, opts: { ...jobOpts, jobId: jobIdDeLlamada(event) } })));
    }
    return { received: messages.length + statuses.length + llamadas.length + delTelefono.length + historia.length };
  }
}

const webchatMessageSchema = z.object({
  visitorId: z.string().min(8).max(80),
  name: z.string().max(80).optional(),
  phone: z.string().max(30).optional(),
  text: z.string().min(1).max(2000),
});

/** Chat web propio: el único canal donde el contacto nace con su visit_id. */
@Public()
@Controller('webchat')
export class WebchatController {
  constructor(
    @InjectQueue(INBOUND_QUEUE) private readonly inbound: Queue<InboundJob>,
    private readonly prisma: PrismaService,
  ) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':channelId/messages')
  @HttpCode(202)
  async send(@Param('channelId') channelId: string, @Body({ schema: webchatMessageSchema }) body: z.infer<typeof webchatMessageSchema>) {
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: channelId, type: 'WEBCHAT', status: 'CONNECTED' } });
    if (!channel) throw new NotFoundException('Chat no disponible');
    const identifiers: InboundMessage['from']['identifiers'] = [
      { type: 'VISIT_ID', value: body.visitorId },
    ];
    if (body.phone) identifiers.push({ type: 'PHONE', value: body.phone });
    const externalMessageId = `webin_${randomUUID()}`;
    await this.inbound.add(
      'message',
      {
        kind: 'message',
        message: {
          accountId: channel.accountId,
          channelId: channel.id,
          externalMessageId,
          from: { identifiers, name: body.name },
          type: 'TEXT',
          body: body.text,
          timestamp: new Date().toISOString(),
        },
      },
      { ...jobOpts, jobId: externalMessageId },
    );
    return { accepted: true };
  }

  /** El widget consulta las respuestas de su visitante. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get(':channelId/messages')
  async history(@Param('channelId') channelId: string, @Query('visitorId') visitorId: string) {
    if (!visitorId) throw new BadRequestException('Falta visitorId');
    const identifier = await this.prisma.personIdentifier.findFirst({
      where: { type: 'VISIT_ID', value: visitorId, person: { conversations: { some: { channelId } } } },
    });
    if (!identifier) return [];
    const messages = await this.prisma.message.findMany({
      where: { conversation: { channelId, personId: identifier.personId }, type: { not: 'NOTE' } },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: { id: true, direction: true, body: true, createdAt: true, senderType: true },
    });
    return messages;
  }
}
