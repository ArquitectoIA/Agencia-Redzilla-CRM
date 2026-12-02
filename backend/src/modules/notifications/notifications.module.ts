import { Module } from '@nestjs/common';
import { PushController } from './push.controller.js';
import { PushListener } from './push.listener.js';
import { PushService } from './push.service.js';
import { WebPushClient } from './web-push.client.js';

/** Avisos push de la PWA: suscripciones por dispositivo y envío al reaccionar a eventos de dominio. */
@Module({
  controllers: [PushController],
  providers: [PushService, PushListener, WebPushClient],
  exports: [PushService],
})
export class NotificationsModule {}
