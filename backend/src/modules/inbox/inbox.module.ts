import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IdentityModule } from '../identity/identity.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { InboxController, InboxResourcesController } from './inbox.controller.js';
import { MediaStorageService } from './media-storage.service.js';
import { InboxService } from './inbox.service.js';
import { InboundProcessor } from './inbound.processor.js';
import { SavedViewsService } from './saved-views.service.js';
import { TemplatesService } from './templates.service.js';
import { INBOUND_QUEUE } from './inbox.types.js';

@Module({
  imports: [IdentityModule, ChannelsModule, BullModule.registerQueue({ name: INBOUND_QUEUE })],
  controllers: [InboxController, InboxResourcesController],
  providers: [InboxService, TemplatesService, SavedViewsService, MediaStorageService, InboundProcessor],
  exports: [InboxService],
})
export class InboxModule {}
