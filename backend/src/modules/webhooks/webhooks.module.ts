import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ChannelsModule } from '../channels/channels.module.js';
import { INBOUND_QUEUE } from '../inbox/inbox.types.js';
import {
  WebchatController,
  WebhooksController,
} from './webhooks.controller.js';
import { DevSimulatorController } from './dev-simulator.controller.js';

@Module({
  imports: [ChannelsModule, BullModule.registerQueue({ name: INBOUND_QUEUE })],
  controllers: [WebhooksController, WebchatController, DevSimulatorController],
})
export class WebhooksModule {}
