import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { DOMAIN_EVENT_PREFIX, type DomainEventType } from './domain-events.js';
import { WEBHOOK_JOB_OPTS } from './webhook-events.js';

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
    const subs = await this.subscriptionsFor(accountId, type);
    // Un trabajo por webhook: si uno falla se reintenta solo ese y los demás no reciben el evento repetido.
    if (subs.length) await this.webhooksQueue.addBulk(subs.map((sub) => ({ name: 'deliver', data: { ...envelope, subscriptionId: sub.id }, opts: WEBHOOK_JOB_OPTS })));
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
    const subs = await this.subscriptionsFor(accountId, type);
    if (subs.length) await this.webhooksQueue.addBulk(envelopes.flatMap((envelope) => subs.map((sub) => ({ name: 'deliver', data: { ...envelope, subscriptionId: sub.id }, opts: WEBHOOK_JOB_OPTS }))));
    return envelopes;
  }

  private subscriptionsFor(accountId: string, type: DomainEventType) {
    return this.prisma.webhookSubscription.findMany({ where: { accountId, isActive: true, events: { has: type } }, select: { id: true } });
  }
}
