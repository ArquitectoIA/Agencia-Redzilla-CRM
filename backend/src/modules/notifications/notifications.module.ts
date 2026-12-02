import { Module } from '@nestjs/common';
import { PreferencesController } from './preferences.controller.js';
import { PreferencesService } from './preferences.service.js';
import { PushController } from './push.controller.js';
import { PushListener } from './push.listener.js';
import { PushService } from './push.service.js';
import { WebPushClient } from './web-push.client.js';

/** Avisos push de la PWA: suscripciones por dispositivo, preferencias de cada persona y envío al reaccionar a eventos de dominio. */
@Module({
  controllers: [PushController, PreferencesController],
  providers: [PushService, PreferencesService, PushListener, WebPushClient],
  exports: [PushService, PreferencesService],
})
export class NotificationsModule {}
