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

  /**
   * Lo mismo que `publish` para muchos eventos del mismo tipo (una carga de contactos): un solo guardado, una sola consulta de
   * webhooks y un solo encolado. Cada evento se emite dentro del monolito igual que con `publish`.
   */
  async publishMany<T extends Record<string, unknown>>(accountId: string, type: DomainEventType, payloads: T[]) {
    if (!payloads.length) return [];
    const events = await this.prisma.domainEvent.createManyAndReturn({
      data: payloads.map((payload) => ({ accountId, type, payload: payload as Prisma.InputJsonValue })),
      select: { id: true, occurredAt: true },
    });
    const envelopes = events.map((event, i) => ({ eventId: event.id, accountId, type, occurredAt: event.occurredAt.toISOString(), payload: payloads[i] }));
    for (const envelope of envelopes) this.emitter.emit(`${DOMAIN_EVENT_PREFIX}${type}`, envelope);
    const subs = await this.prisma.webhookSubscription.count({ where: { accountId, isActive: true, events: { has: type } } });
    if (subs > 0) await this.webhooksQueue.addBulk(envelopes.map((envelope) => ({ name: 'deliver', data: envelope, opts: { attempts: 5, backoff: { type: 'exponential' as const, delay: 5000 } } })));
    return envelopes;
  }
}
