import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EventsService, WEBHOOKS_OUT_QUEUE } from './events.service.js';
import { WebhookDeliveryService } from './webhook-delivery.service.js';
import { WebhooksAdminController } from './webhooks-admin.controller.js';
import { WebhooksAdminService } from './webhooks-admin.service.js';
import { WebhooksOutProcessor } from './webhooks-out.processor.js';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: WEBHOOKS_OUT_QUEUE })],
  controllers: [WebhooksAdminController],
  providers: [EventsService, WebhookDeliveryService, WebhooksAdminService, WebhooksOutProcessor],
  exports: [EventsService, WebhookDeliveryService],
})
export class EventsModule {}
