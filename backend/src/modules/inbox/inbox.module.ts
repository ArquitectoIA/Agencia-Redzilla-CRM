import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IdentityModule } from '../identity/identity.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { InboxController, InboxResourcesController } from './inbox.controller.js';
import { LibraryController } from './library.controller.js';
import { LibraryService } from './library.service.js';
import { StickersController } from './stickers.controller.js';
import { StickersService } from './stickers.service.js';
import { MediaStorageService } from './media-storage.service.js';
import { InboxService } from './inbox.service.js';
import { InboundProcessor } from './inbound.processor.js';
import { GeocodingService } from './geocoding.service.js';
import { SavedPlacesService } from './saved-places.service.js';
import { SavedViewsService } from './saved-views.service.js';
import { TemplatesService } from './templates.service.js';
import { TemplateAdminService } from './template-admin.service.js';
import { TemplatesController } from './templates.controller.js';
import { INBOUND_QUEUE } from './inbox.types.js';

@Module({
  imports: [IdentityModule, ChannelsModule, BullModule.registerQueue({ name: INBOUND_QUEUE })],
  controllers: [InboxController, InboxResourcesController, TemplatesController, LibraryController, StickersController],
  providers: [InboxService, TemplatesService, TemplateAdminService, SavedViewsService, SavedPlacesService, GeocodingService, MediaStorageService, LibraryService, StickersService, InboundProcessor],
  exports: [InboxService, TemplatesService],
})
export class InboxModule {}
