import { Injectable } from '@nestjs/common';
// web-push 4 es solo ESM y exporta funciones sueltas, sin `default`.
import * as webpush from 'web-push';
import { env } from '../../config/env.js';

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Contenido de un aviso. Lo recibe el service worker de la PWA, que lo muestra tal cual. */
export interface PushPayload {
  title: string;
  body: string;
  /** Ruta de la PWA que se abre al tocar el aviso (siempre relativa, nunca de otro sitio). */
  url: string;
  /** Avisos con la misma etiqueta se reemplazan entre sí en vez de apilarse. */
  tag: string;
  /** La conversación del aviso: la aplicación lo usa para cerrarlo cuando la persona abre esa conversación. */
  conversationId?: string;
  /** Actualiza el aviso sin sonar ni vibrar (los mensajes siguientes de una conversación ya avisada). */
  silent?: boolean;
  /** Conversaciones sin leer de quien recibe el aviso: el número sobre el icono de la app instalada. */
  badge?: number;
}

/** Envoltura delgada de `web-push`: aísla la librería para poder simularla en las pruebas. */
@Injectable()
export class WebPushClient {
  readonly publicKey = env().VAPID_PUBLIC_KEY;

  constructor() {
    if (this.enabled) webpush.setVapidDetails(env().VAPID_SUBJECT, this.publicKey, env().VAPID_PRIVATE_KEY);
  }

  get enabled(): boolean {
    return Boolean(this.publicKey);
  }

  /** Rechaza con un error que lleva `statusCode`: 404 o 410 significan que el dispositivo ya no existe. */
  async send(target: PushTarget, payload: PushPayload): Promise<void> {
    await webpush.sendNotification(target, JSON.stringify(payload), { TTL: 60 * 60, urgency: 'high' });
  }
}
