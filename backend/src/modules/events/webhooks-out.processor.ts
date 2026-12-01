import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { WEBHOOKS_OUT_QUEUE } from './events.service.js';
import type { DomainEventEnvelope } from './domain-events.js';

/** Entrega firmada (HMAC-SHA256) de eventos a los webhooks de cada cuenta, con reintentos. */
@Processor(WEBHOOKS_OUT_QUEUE)
export class WebhooksOutProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksOutProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {
    super();
  }

  async process(job: Job<DomainEventEnvelope>) {
    const event = job.data;
    const subs = await this.prisma.webhookSubscription.findMany({
      where: { accountId: event.accountId, isActive: true, events: { has: event.type } },
    });
    const body = JSON.stringify(event);
    for (const sub of subs) {
      const signature = this.crypto.hmacSha256Hex(sub.secret, body);
      const res = await fetch(sub.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-redzy-event': event.type,
          'x-redzy-event-id': event.eventId,
          'x-redzy-signature': `sha256=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        this.logger.warn(`Webhook ${sub.url} respondió ${res.status}`);
        throw new Error(`Webhook ${sub.id} falló con ${res.status}`);
      }
    }
  }
}
