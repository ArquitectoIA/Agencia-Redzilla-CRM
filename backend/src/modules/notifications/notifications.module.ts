import { Module } from '@nestjs/common';
import { InboxModule } from '../inbox/inbox.module.js';
import { UsersModule } from '../users/users.module.js';
import { PreferencesController } from './preferences.controller.js';
import { PreferencesService } from './preferences.service.js';
import { PushController } from './push.controller.js';
import { PushListener } from './push.listener.js';
import { PushService } from './push.service.js';
import { WebPushClient } from './web-push.client.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { SoporteModule } from '../soporte/soporte.module.js';
import { SoporteAvisoListener } from './soporte-aviso.listener.js';
import { TrialNoticeService } from './trial-notice.service.js';

/** Avisos push de la PWA: suscripciones por dispositivo, preferencias de cada persona y envío al reaccionar a eventos de dominio. */
@Module({
  imports: [InboxModule, UsersModule, TenancyModule, SoporteModule],
  controllers: [PushController, PreferencesController],
  providers: [PushService, PreferencesService, PushListener, WebPushClient, TrialNoticeService, SoporteAvisoListener],
  exports: [PushService, PreferencesService],
})
export class NotificationsModule {}
