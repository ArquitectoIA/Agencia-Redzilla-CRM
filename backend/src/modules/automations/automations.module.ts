import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { InboxModule } from '../inbox/inbox.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { AutomationsController } from './automations.controller.js';
import { AutomationsProcessor, AutomationsService } from './automations.service.js';
import { AutomationsEngine } from './automations.engine.js';
import { AUTOMATIONS_QUEUE } from './automation.types.js';

@Module({
  imports: [InboxModule, TagsModule, PipelineModule, RoutingModule, BullModule.registerQueue({ name: AUTOMATIONS_QUEUE })],
  controllers: [AutomationsController],
  providers: [AutomationsService, AutomationsEngine, AutomationsProcessor],
  exports: [AutomationsEngine],
})
export class AutomationsModule {}
