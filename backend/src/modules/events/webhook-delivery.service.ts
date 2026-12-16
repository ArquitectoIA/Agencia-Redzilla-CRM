import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { postJsonSafely, type SafePostOptions, type SafePostResult } from '../../common/http/safe-post.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { DomainEventEnvelope } from './domain-events.js';
import { EventsService } from './events.service.js';
import { DELIVERY_RETENTION_DAYS, FAILING_AFTER } from './webhook-events.js';

export interface DeliverableWebhook {
  id: string;
  accountId: string;
  url: string;
  secret: string;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'sin nombre';
  }
}

/** Entrega firmada de un evento a un webhook, con su registro y la marca de «fallando». */
@Injectable()
export class WebhookDeliveryService {
  private readonly logger = new Logger(WebhookDeliveryService.name);
  /** Solo lo cambian las pruebas automáticas, para llegar a un servidor local. */
  sendOptions: SafePostOptions = {};

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly events: EventsService,
  ) {}

  /** El secreto se guarda cifrado («v1:…»); los webhooks anteriores a E3 lo tienen en claro y se leen igual. */
  readSecret(stored: string): string {
    return stored.startsWith('v1:') ? this.crypto.decrypt(stored) : stored;
  }

  /** Envía el evento, anota el intento y actualiza la salud del webhook. No lanza: devuelve el resultado. */
  async deliver(sub: DeliverableWebhook, event: DomainEventEnvelope, opts: { isTest?: boolean } = {}): Promise<SafePostResult> {
    const body = JSON.stringify(event);
    const signature = this.crypto.hmacSha256Hex(this.readSecret(sub.secret), body);
    const result = await postJsonSafely(
      sub.url,
      body,
      { 'x-redzy-event': event.type, 'x-redzy-event-id': event.eventId, 'x-redzy-signature': `sha256=${signature}` },
      this.sendOptions,
    );
    await this.record(sub, event, result, opts.isTest === true);
    return result;
  }

  private async record(sub: DeliverableWebhook, event: DomainEventEnvelope, result: SafePostResult, isTest: boolean) {
    try {
      await this.prisma.webhookDelivery.create({
        data: {
          accountId: sub.accountId,
          subscriptionId: sub.id,
          eventId: event.eventId,
          eventType: event.type,
          isTest,
          success: result.ok,
          statusCode: result.statusCode,
          error: result.error,
          durationMs: Math.max(0, Math.round(result.durationMs)),
        },
      });
      if (result.ok) {
        await this.prisma.webhookSubscription.updateMany({ where: { id: sub.id, accountId: sub.accountId }, data: { consecutiveFailures: 0, failingSince: null } });
        return;
      }
      // Las pruebas a mano no cuentan: quien las hace ya está viendo el resultado.
      if (isTest) return;
      const updated = await this.prisma.webhookSubscription.update({ where: { id: sub.id }, data: { consecutiveFailures: { increment: 1 } }, select: { consecutiveFailures: true, failingSince: true, description: true, url: true } });
      if (updated.consecutiveFailures >= FAILING_AFTER && !updated.failingSince) {
        // Solo quien logra poner la marca avisa: dos fallos a la vez no mandan el aviso dos veces.
        const { count } = await this.prisma.webhookSubscription.updateMany({ where: { id: sub.id, failingSince: null }, data: { failingSince: new Date() } });
        if (!count) return;
        await this.prisma.auditLog.create({ data: { accountId: sub.accountId, action: 'webhook.failing', entity: 'WebhookSubscription', entityId: sub.id, diff: { consecutiveFailures: updated.consecutiveFailures } } });
        // Aviso a quien administra la cuenta (lo recibe el módulo de avisos). El nombre es la descripción o, si no tiene, solo el sitio: la ruta puede llevar claves.
        await this.events.publish(sub.accountId, 'webhook.failing', { subscriptionId: sub.id, label: updated.description || hostOf(updated.url), consecutiveFailures: updated.consecutiveFailures });
        this.logger.warn(`Webhook ${sub.id} marcado como fallando tras ${updated.consecutiveFailures} intentos seguidos`);
      }
    } catch (error) {
      // Anotar el intento no debe tumbar la entrega.
      this.logger.warn(`No se pudo anotar la entrega del webhook ${sub.id} (${error instanceof Error ? error.name : 'error'})`);
    }
  }

  @Cron('30 3 * * *')
  async prune() {
    const cutoff = new Date(Date.now() - DELIVERY_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (count) this.logger.log(`Entregas de webhooks: ${count} anteriores a ${DELIVERY_RETENTION_DAYS} días borradas`);
  }
}
