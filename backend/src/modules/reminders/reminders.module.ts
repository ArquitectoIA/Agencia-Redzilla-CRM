import { Module } from '@nestjs/common';
import { InboxModule } from '../inbox/inbox.module.js';
import { AutomationsModule } from '../automations/automations.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { RemindersController } from './reminders.controller.js';
import { RemindersService } from './reminders.service.js';

@Module({
  imports: [InboxModule, AutomationsModule, TasksModule],
  controllers: [RemindersController],
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
