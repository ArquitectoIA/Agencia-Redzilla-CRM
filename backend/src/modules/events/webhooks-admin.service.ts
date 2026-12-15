import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { checkPublicUrl } from '../../common/http/safe-post.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { DomainEventEnvelope } from './domain-events.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';
import { MAX_WEBHOOKS, WEBHOOK_EVENTS, WEBHOOK_TEST_EVENT } from './webhook-events.js';

interface WebhookRow {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  isActive: boolean;
  consecutiveFailures: number;
  failingSince: Date | null;
  createdAt: Date;
}

/** Vista de un webhook para quien lo administra: nunca lleva el secreto. */
function toView(row: WebhookRow, last?: { success: boolean; statusCode: number | null; createdAt: Date } | null) {
  return {
    id: row.id,
    url: row.url,
    description: row.description,
    events: row.events,
    isActive: row.isActive,
    failing: row.failingSince !== null,
    failingSince: row.failingSince,
    consecutiveFailures: row.consecutiveFailures,
    createdAt: row.createdAt,
    lastDelivery: last ? { success: last.success, statusCode: last.statusCode, at: last.createdAt } : null,
  };
}

const VIEW_SELECT = { id: true, url: true, description: true, events: true, isActive: true, consecutiveFailures: true, failingSince: true, createdAt: true } as const;

@Injectable()
export class WebhooksAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly delivery: WebhookDeliveryService,
  ) {}

  catalog() {
    return WEBHOOK_EVENTS.map(({ type, label, description }) => ({ type, label, description }));
  }

  async list() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.webhookSubscription.findMany({ where: { accountId }, orderBy: { createdAt: 'desc' }, select: VIEW_SELECT });
    const last = rows.length
      ? await this.prisma.webhookDelivery.findMany({
          where: { accountId, subscriptionId: { in: rows.map((r) => r.id) } },
          orderBy: [{ subscriptionId: 'asc' }, { createdAt: 'desc' }],
          distinct: ['subscriptionId'],
          select: { subscriptionId: true, success: true, statusCode: true, createdAt: true },
        })
      : [];
    const bySub = new Map(last.map((d) => [d.subscriptionId, d]));
    return rows.map((r) => toView(r, bySub.get(r.id)));
  }

  /** Crea el webhook y devuelve su secreto de firma completo. Es la única vez que se puede ver. */
  async create(input: { url: string; events: string[]; description?: string }) {
    const { accountId, userId } = TenantContext.current();
    await this.assertUrl(input.url);
    const total = await this.prisma.webhookSubscription.count({ where: { accountId } });
    if (total >= MAX_WEBHOOKS) throw new BadRequestException(`La cuenta ya tiene ${MAX_WEBHOOKS} webhooks. Borra alguno antes de crear otro.`);

    const secret = `whsec_${this.crypto.randomToken(32)}`;
    const row = await this.prisma.webhookSubscription.create({
      data: { accountId, url: input.url, secret: this.crypto.encrypt(secret), events: input.events, description: input.description ?? null, createdById: userId },
      select: VIEW_SELECT,
    });
    await this.audit.log('webhook.created', 'WebhookSubscription', row.id, { url: row.url, events: row.events });
    return { ...toView(row), secret };
  }

  async update(id: string, input: { url?: string; events?: string[]; description?: string | null; isActive?: boolean }) {
    const { accountId } = TenantContext.current();
    const current = await this.prisma.webhookSubscription.findFirst({ where: { id, accountId }, select: { id: true, url: true } });
    if (!current) throw new NotFoundException('Webhook no encontrado');
    if (input.url !== undefined && input.url !== current.url) await this.assertUrl(input.url);
    const data: Record<string, unknown> = { ...input };
    // Encenderlo o cambiarle la dirección es empezar de nuevo: se quita la marca de «fallando».
    if (input.isActive === true || (input.url !== undefined && input.url !== current.url)) Object.assign(data, { consecutiveFailures: 0, failingSince: null });
    const row = await this.prisma.webhookSubscription.update({ where: { id: current.id }, data, select: VIEW_SELECT });
    await this.audit.log('webhook.updated', 'WebhookSubscription', row.id, { ...input });
    return toView(row);
  }

  async remove(id: string) {
    const { accountId } = TenantContext.current();
    const { count } = await this.prisma.webhookSubscription.deleteMany({ where: { id, accountId } });
    if (!count) throw new NotFoundException('Webhook no encontrado');
    await this.audit.log('webhook.deleted', 'WebhookSubscription', id);
  }

  /** Manda un evento de prueba firmado y devuelve lo que respondió el destino. Queda en el registro de entregas. */
  async test(id: string) {
    const { accountId } = TenantContext.current();
    const sub = await this.prisma.webhookSubscription.findFirst({ where: { id, accountId } });
    if (!sub) throw new NotFoundException('Webhook no encontrado');
    const event: DomainEventEnvelope = {
      eventId: `test_${this.crypto.randomToken(9)}`,
      accountId,
      type: WEBHOOK_TEST_EVENT as DomainEventEnvelope['type'],
      occurredAt: new Date().toISOString(),
      payload: { message: 'Esto es una prueba de Redzy. Si la recibes, tu webhook funciona.' },
    };
    const result = await this.delivery.deliver(sub, event, { isTest: true });
    return { ok: result.ok, statusCode: result.statusCode, error: result.error, durationMs: result.durationMs };
  }

  /** Entregas de un webhook de la cuenta, de la más reciente a la más antigua. */
  async deliveries(id: string, params: { cursor?: string; take?: number }) {
    const { accountId } = TenantContext.current();
    const sub = await this.prisma.webhookSubscription.findFirst({ where: { id, accountId }, select: { id: true } });
    if (!sub) throw new NotFoundException('Webhook no encontrado');
    const take = Math.min(params.take ?? 30, 100);
    const rows = await this.prisma.webhookDelivery.findMany({
      where: { accountId, subscriptionId: sub.id },
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, eventType: true, isTest: true, success: true, statusCode: true, error: true, durationMs: true, createdAt: true },
    });
    const hasMore = rows.length > take;
    return { data: rows.slice(0, take), nextCursor: hasMore ? rows[take - 1].id : null };
  }

  private async assertUrl(url: string) {
    const problem = await checkPublicUrl(url);
    if (problem) throw new BadRequestException(problem);
  }
}
