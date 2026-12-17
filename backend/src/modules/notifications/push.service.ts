import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { WebPushClient, type PushPayload } from './web-push.client.js';

export interface SubscribeInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}

interface StoredKeys {
  p256dh: string;
  auth: string;
}

/** Códigos con los que el servicio push avisa que el dispositivo ya no existe. */
const GONE = new Set([404, 410]);

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly client: WebPushClient,
  ) {}

  /** Clave pública que el navegador necesita para suscribirse. `null` = los avisos están apagados. */
  publicKey() {
    return { enabled: this.client.enabled, publicKey: this.client.enabled ? this.client.publicKey : null };
  }

  /**
   * Guarda el dispositivo del usuario en la cuenta activa. El `endpoint` es único: si el mismo navegador
   * se vuelve a suscribir (otro usuario en un equipo compartido, o renovación), la fila cambia de dueño.
   */
  async subscribe(input: SubscribeInput) {
    const { accountId, userId } = TenantContext.current();
    const keysEncrypted = this.crypto.encrypt(JSON.stringify(input.keys satisfies StoredKeys));
    const row = await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { accountId, userId, endpoint: input.endpoint, keysEncrypted, userAgent: input.userAgent },
      update: { accountId, userId, keysEncrypted, userAgent: input.userAgent },
      select: { id: true },
    });
    return { id: row.id };
  }

  /** Quita un dispositivo propio. Idempotente: borrar uno que no existe (o ajeno) no falla ni revela nada. */
  async unsubscribe(endpoint: string) {
    const { accountId, userId } = TenantContext.current();
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, accountId, userId } });
  }

  /**
   * Quién tiene avisos activados en la cuenta activa: cuántos dispositivos y la última entrega lograda.
   * Solo cuenta y fechas; el endpoint y las claves del dispositivo nunca salen del servicio.
   */
  async membersStatus() {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.pushSubscription.groupBy({
      by: ['userId'],
      where: { accountId },
      _count: { _all: true },
      _max: { lastSuccessAt: true },
    });
    return {
      enabled: this.client.enabled,
      members: rows.map((row) => ({ userId: row.userId, devices: row._count._all, lastSuccessAt: row._max.lastSuccessAt })),
    };
  }

  /**
   * Avisa a todos los dispositivos de un usuario en una cuenta. Nunca lanza: un aviso que falla no debe
   * romper el flujo de negocio que lo originó (asignar, vencer el SLA).
   */
  async sendToUser(accountId: string, userId: string, payload: PushPayload): Promise<{ sent: number; removed: number }> {
    if (!this.client.enabled) return { sent: 0, removed: 0 };
    return this.deliver({ accountId, userId }, payload);
  }

  /**
   * A7 · Avisa a todos los dispositivos de una persona, estén suscritos desde la cuenta que sea. Es para el equipo de la
   * plataforma, que atiende todas las cuentas y activa los avisos desde la que tenga abierta. Nunca para datos de una cuenta.
   */
  async sendToUserEverywhere(userId: string, payload: PushPayload): Promise<{ sent: number; removed: number }> {
    if (!this.client.enabled) return { sent: 0, removed: 0 };
    return this.deliver({ userId }, payload);
  }

  private async deliver(where: { accountId?: string; userId: string }, payload: PushPayload): Promise<{ sent: number; removed: number }> {
    const subscriptions = await this.prisma.pushSubscription.findMany({ where });
    let sent = 0;
    const gone: string[] = [];
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          const keys = JSON.parse(this.crypto.decrypt(subscription.keysEncrypted)) as StoredKeys;
          await this.client.send({ endpoint: subscription.endpoint, keys }, payload);
          sent += 1;
          await this.prisma.pushSubscription.update({ where: { id: subscription.id }, data: { lastSuccessAt: new Date() } });
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status !== undefined && GONE.has(status)) {
            gone.push(subscription.id);
            return;
          }
          // Solo el id: el endpoint es una dirección secreta del dispositivo y no va a los registros.
          this.logger.warn(`Aviso push no entregado (suscripción ${subscription.id}, estado ${status ?? 'desconocido'})`);
        }
      }),
    );
    if (gone.length > 0) await this.prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
    return { sent, removed: gone.length };
  }
}
