import { Logger } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { estaBloqueada } from '../tenancy/cuenta-bloqueada.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { WEBHOOKS_OUT_QUEUE } from './events.service.js';
import type { DomainEventEnvelope } from './domain-events.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';
import { WEBHOOK_JOB_OPTS } from './webhook-events.js';

/** Datos de un trabajo: el evento y, desde E3, el webhook al que va (uno por trabajo, así un fallo no repite el evento en los demás). */
export type WebhookJob = DomainEventEnvelope & { subscriptionId?: string };

/** Entrega firmada (HMAC-SHA256) de eventos a los webhooks de cada cuenta, con reintentos por webhook. */
@Processor(WEBHOOKS_OUT_QUEUE)
export class WebhooksOutProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksOutProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: WebhookDeliveryService,
    @InjectQueue(WEBHOOKS_OUT_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async process(job: Job<WebhookJob>) {
    const { subscriptionId, ...event } = job.data;
    if (!subscriptionId) {
      // Trabajo anterior a E3, que iba a todos los webhooks juntos: se reparte uno por webhook.
      const subs = await this.prisma.webhookSubscription.findMany({ where: { accountId: event.accountId, isActive: true, events: { has: event.type } }, select: { id: true } });
      if (subs.length) await this.queue.addBulk(subs.map((s) => ({ name: 'deliver', data: { ...event, subscriptionId: s.id }, opts: WEBHOOK_JOB_OPTS })));
      return;
    }
    const sub = await this.prisma.webhookSubscription.findFirst({ where: { id: subscriptionId, accountId: event.accountId, isActive: true } });
    if (!sub) return; // se borró o se apagó mientras esperaba
    // A4 · Cuenta sin pagar: no salen datos a terceros. El evento no se reenvía al pagar.
    if (await estaBloqueada(this.prisma, event.accountId)) return;
    const result = await this.delivery.deliver(sub, event as DomainEventEnvelope);
    if (!result.ok && !result.blocked) {
      this.logger.warn(`Webhook ${sub.id} falló (${result.statusCode ?? 'sin respuesta'})`);
      throw new Error(`Webhook ${sub.id} falló: ${result.error}`);
    }
  }
}
