import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { DOMAIN_EVENT_PREFIX, type DomainEventType } from './domain-events.js';

export const WEBHOOKS_OUT_QUEUE = 'webhooks-out';

/**
 * Publica eventos de dominio: los guarda en el outbox (DomainEvent), los emite
 * dentro del monolito (otros módulos reaccionan sin acoplarse) y los encola
 * hacia los webhooks salientes de la cuenta.
 */
@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emitter: EventEmitter2,
    @InjectQueue(WEBHOOKS_OUT_QUEUE) private readonly webhooksQueue: Queue,
  ) {}

  async publish<T extends Record<string, unknown>>(accountId: string, type: DomainEventType, payload: T) {
    const event = await this.prisma.domainEvent.create({
      data: { accountId, type, payload: payload as Prisma.InputJsonValue },
    });
    const envelope = { eventId: event.id, accountId, type, occurredAt: event.occurredAt.toISOString(), payload };
    this.emitter.emit(`${DOMAIN_EVENT_PREFIX}${type}`, envelope);
    const subs = await this.prisma.webhookSubscription.count({
      where: { accountId, isActive: true, events: { has: type } },
    });
    if (subs > 0) {
      await this.webhooksQueue.add('deliver', envelope, { attempts: 5, backoff: { type: 'exponential', delay: 5000 } });
    }
    return envelope;
  }
}
