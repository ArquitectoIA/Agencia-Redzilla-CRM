import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EventsService, WEBHOOKS_OUT_QUEUE } from './events.service.js';
import { WebhooksOutProcessor } from './webhooks-out.processor.js';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: WEBHOOKS_OUT_QUEUE })],
  providers: [EventsService, WebhooksOutProcessor],
  exports: [EventsService],
})
export class EventsModule {}
