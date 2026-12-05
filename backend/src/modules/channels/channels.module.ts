import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { MessagingLimitService } from './messaging-limit.js';
import { CHANNEL_ADAPTERS } from './channel-adapter.js';
import { WhatsAppCloudAdapter } from './adapters/whatsapp-cloud.adapter.js';
import { InstagramAdapter, MessengerAdapter, TelegramAdapter, TiktokAdapter, WebchatAdapter } from './adapters/simple.adapters.js';

const adapters = [WhatsAppCloudAdapter, WebchatAdapter, InstagramAdapter, MessengerAdapter, TelegramAdapter, TiktokAdapter];

@Module({
  controllers: [ChannelsController],
  providers: [
    ChannelsService,
    MessagingLimitService,
    ...adapters,
    { provide: CHANNEL_ADAPTERS, useFactory: (...a: unknown[]) => a, inject: adapters },
  ],
  exports: [ChannelsService, MessagingLimitService],
})
export class ChannelsModule {}
