import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { SequencesController } from './sequences.controller.js';
import { SequencesRunner } from './sequences.runner.js';
import { SequencesService } from './sequences.service.js';

@Module({
  imports: [ChannelsModule, IdentityModule, InboxModule, TagsModule, TenancyModule],
  controllers: [SequencesController],
  providers: [SequencesService, SequencesRunner],
  exports: [SequencesService],
})
export class SequencesModule {}
