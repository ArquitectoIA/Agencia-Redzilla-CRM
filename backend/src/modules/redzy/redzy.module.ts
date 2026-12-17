import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ContactsModule } from '../contacts/contacts.controller.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { RedzyController } from './redzy.controller.js';
import { RedzyService } from './redzy.service.js';

@Module({
  imports: [AiModule, ContactsModule, IdentityModule, PipelineModule, TagsModule, TasksModule],
  controllers: [RedzyController],
  providers: [RedzyService],
})
export class RedzyModule {}
