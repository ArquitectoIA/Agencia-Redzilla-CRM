import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { UsersModule } from '../users/users.module.js';
import { AudienceService } from './audience.service.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastDraftsService } from './drafts.service.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';
import { VariablesService } from './variables.service.js';

/** Difusiones: va al final de la cadena de módulos; ninguno depende de él. */
@Module({
  imports: [UsersModule, IdentityModule, PipelineModule, InboxModule, ChannelsModule, TagsModule],
  controllers: [BroadcastsController],
  providers: [BroadcastsService, BroadcastDraftsService, BroadcastLifecycleService, BroadcastsAccessService, AudienceService, VariablesService],
  exports: [AudienceService, VariablesService],
})
export class BroadcastsModule {}
